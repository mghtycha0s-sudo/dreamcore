import { Curve, Vector3 } from 'three';
import type { PlacedBuilding, WorldSnapshot } from '../state/worldState';
import { COASTER_SIDES, type CoasterPort, type CoasterSegment } from './coasterNetwork';

// ---------------------------------------------------------------------------
// Railway: rails drawn like paths, stations set into the line. The track keeps
// a gentle grade: where the ground steps up a terrace, the rails start to climb
// a few tiles early on a viaduct, and they leave a higher terrace the same way.
// One train per line runs from station to station, round a closed loop or back
// and forth along an open line.
// ---------------------------------------------------------------------------

export const RAIL_TRACK = 'rail_track';
export const RAIL_STATION = 'rail_station';

/** Steepest the rails may climb, in height per tile. */
const MAX_GRADE = 0.17;
/** Railhead above the ground of its tile. */
const BED = 0.05;
/** Over water the line crosses high enough for boats to pass beneath. */
const WATER_CLEARANCE = 0.35;
/** Dips no longer than this many tiles are bridged level. */
const DIP_SPAN = 3;

export interface RailRoute {
  /** Railhead above the tile's base at its centre. */
  height: number;
  entry: CoasterPort;
  exit: CoasterPort;
  openEntry: boolean;
  openExit: boolean;
  seed: number;
  /** The line's first station carries the train: every tile, relative to it. */
  train?: { closed: boolean; segments: CoasterSegment[]; stops: number[]; stations: (string | null)[] };
}

interface RailGrid {
  cellIndex: (x: number, z: number) => number;
  isInsideGrid: (x: number, z: number) => boolean;
}

type RailTile = Pick<PlacedBuilding, 'type' | 'gridX' | 'gridZ' | 'rotation'> & Partial<Pick<PlacedBuilding, 'coveredPaths'>>;

export function isRailModule(type: string | null | undefined): boolean {
  return type === RAIL_TRACK || type === RAIL_STATION;
}

/** A rail tile laid over a footpath: a level crossing (Bahnübergang). The path is kept in `coveredPaths`. */
export function isRailCrossing(b: { type: string; coveredPaths?: readonly unknown[] } | undefined): boolean {
  return b?.type === RAIL_TRACK && Boolean(b.coveredPaths?.length);
}

/** Grid sides (N=1, E=2, S=4, W=8) on which a crossing's footpath continues: across the rails. */
export function crossingPathSides(route: Pick<RailRoute, 'entry' | 'exit'> | undefined): number {
  const along = (1 << (route?.entry.side ?? 3)) | (1 << (route?.exit.side ?? 1));
  return 15 & ~along;
}

/** Tiles a walker can step onto: paths, queue rails, benches on paths and crossings. */
function isPathLike(b: RailTile | undefined): boolean {
  if (!b) return false;
  // 'park_queue' is PARK_QUEUE of the building registry, which imports this module
  return b.type === 'dream_path' || b.type === 'park_queue' ||
    ((b.type === 'park_bench' || b.type === RAIL_TRACK) && Boolean(b.coveredPaths?.length));
}

/** A station lies across the line; its platform faces the front. */
export function railStationSides(rotation: number): [number, number] {
  return [(3 + rotation) % 4, (1 + rotation) % 4];
}

/** Match tangents and curvature at tile boundaries, including reverse curves. */
export class RailCurve extends Curve<Vector3> {
  constructor(private entry: CoasterPort, private exit: CoasterPort, private offset = new Vector3()) {
    super();
  }

  getPoint(t: number, target = new Vector3()): Vector3 {
    const [ix, iz] = COASTER_SIDES[this.entry.side];
    const [ox, oz] = COASTER_SIDES[this.exit.side];
    const s = 1 - t;
    const blend = t ** 3 * (10 + t * (-15 + 6 * t));
    const incoming = s ** 3 * t * (1 + 3 * t);
    const outgoing = -(t ** 3 * s * (1 + 3 * s));
    const a = (1 - blend) * 0.5 - incoming;
    const b = blend * 0.5 + outgoing;
    return target.set(ix * a + ox * b,
      this.entry.height * (1 - blend) + this.exit.height * blend + this.entry.slope * incoming + this.exit.slope * outgoing,
      iz * a + oz * b).add(this.offset);
  }
}

function accepts(tile: RailTile, side: number): boolean {
  return tile.type !== RAIL_STATION || railStationSides(tile.rotation).includes(side);
}

function linked(a: RailTile, side: number, b: RailTile | undefined): boolean {
  return Boolean(b && isRailModule(b.type) && accepts(a, side) && accepts(b, (side + 2) % 4));
}

const CROSSING_CURVE = 'Bahnübergang nur auf geradem Gleis – in Kurven kann kein Weg unter den Schienen liegen';
const CROSSING_ANGLE = 'Weg und Gleis müssen sich im rechten Winkel kreuzen – ein Gleis kann nicht längs auf einem Weg liegen';

/** A rail on a path must run straight, and the path may only continue across it. */
function crossingProblem(tile: RailTile, at: (x: number, z: number) => RailTile | undefined): string | undefined {
  if (!isRailCrossing(tile)) return undefined;
  const open: number[] = [];
  COASTER_SIDES.forEach(([dx, dz], side) => {
    if (linked(tile, side, at(tile.gridX + dx, tile.gridZ + dz))) open.push(side);
  });
  if (open.length === 2 && (open[0] + 2) % 4 !== open[1]) return CROSSING_CURVE;
  // A lone tile has no direction yet: it follows the path once the line continues
  if (!open.length) return undefined;
  for (const side of [open[0], (open[0] + 2) % 4]) {
    const [dx, dz] = COASTER_SIDES[side];
    if (isPathLike(at(tile.gridX + dx, tile.gridZ + dz))) return CROSSING_ANGLE;
  }
  return undefined;
}

export function railPlacementProblem(
  type: string, gx: number, gz: number, rotation: number, occupancy: ReadonlyMap<number, PlacedBuilding>,
  { cellIndex, isInsideGrid }: RailGrid
): string | undefined {
  // Paths matter too: one laid over a rail, or beside a crossing, changes what that crossing is
  if (!isRailModule(type) && type !== 'dream_path') return undefined;
  const start = cellIndex(gx, gz);
  const existing = occupancy.get(start);
  let placed: RailTile = { type, gridX: gx, gridZ: gz, rotation };
  if (type === RAIL_TRACK && existing?.type === 'dream_path') placed = { ...placed, coveredPaths: [existing] };
  // A path over a plain rail makes it a crossing; the stand-in only has to look covered
  if (type === 'dream_path' && existing?.type === RAIL_TRACK) {
    placed = { ...existing, coveredPaths: [{ ...existing, type: 'dream_path' }] };
  }
  const at = (x: number, z: number) => {
    if (!isInsideGrid(x, z)) return undefined;
    const index = cellIndex(x, z);
    return index === start ? placed : occupancy.get(index);
  };
  // Only this tile and its neighbours can gain a third branch or a bad crossing
  for (const tile of [placed, ...COASTER_SIDES.map(([dx, dz]) => at(gx + dx, gz + dz))]) {
    if (!tile) continue;
    const crossing = crossingProblem(tile, at);
    if (crossing) return crossing;
    if (!isRailModule(tile.type)) continue;
    let degree = 0;
    COASTER_SIDES.forEach(([dx, dz], side) => {
      if (linked(tile, side, at(tile.gridX + dx, tile.gridZ + dz))) degree++;
    });
    if (degree > 2) return 'Weichen gibt es noch nicht: hier würde sich die Strecke verzweigen';
  }
  return undefined;
}

export function resolveRailRoutes(
  world: Pick<WorldSnapshot, 'buildings'> & Partial<Pick<WorldSnapshot, 'levelMask' | 'waterMask'>>,
  { cellIndex, isInsideGrid }: RailGrid,
  terraceTopY: (level: number) => number
): Map<string, RailRoute> {
  const result = new Map<string, RailRoute>();
  const tiles = world.buildings.filter(b => isRailModule(b.type));
  const byCell = new Map(tiles.map(b => [cellIndex(b.gridX, b.gridZ), b]));
  const links = (b: PlacedBuilding) => COASTER_SIDES.flatMap(([dx, dz], side) => {
    const x = b.gridX + dx, z = b.gridZ + dz;
    const next = isInsideGrid(x, z) ? byCell.get(cellIndex(x, z)) : undefined;
    return next && linked(b, side, next) ? [next] : [];
  });
  const anyAt = new Map(world.buildings.map(b => [cellIndex(b.gridX, b.gridZ), b]));
  // A lone crossing runs at right angles to the path it lies on
  const alongPath = (b: PlacedBuilding, sides: readonly number[]) => sides.some(side => {
    const [dx, dz] = COASTER_SIDES[side];
    const x = b.gridX + dx, z = b.gridZ + dz;
    return isInsideGrid(x, z) && isPathLike(anyAt.get(cellIndex(x, z)));
  });
  const base = (b: PlacedBuilding) => terraceTopY(world.levelMask?.[cellIndex(b.gridX, b.gridZ)] ?? 0);
  const sideTo = (a: PlacedBuilding, b: PlacedBuilding) =>
    COASTER_SIDES.findIndex(([dx, dz]) => a.gridX + dx === b.gridX && a.gridZ + dz === b.gridZ);

  const seen = new Set<string>();
  for (const tile of tiles) {
    if (seen.has(tile.id)) continue;
    const component = [tile];
    seen.add(tile.id);
    for (const b of component) {
      for (const next of links(b)) {
        if (seen.has(next.id)) continue;
        seen.add(next.id);
        component.push(next);
      }
    }
    if (component.some(b => links(b).length > 2)) continue;

    // Line order: from one end, or round the loop from its first station
    const ends = component.filter(b => links(b).length <= 1);
    const closed = ends.length === 0 && component.length > 2;
    const first = ends[0] ?? component.find(b => b.type === RAIL_STATION) ?? component[0];
    const order = [first];
    for (let previous: PlacedBuilding | undefined, b = first; order.length < component.length;) {
      const next = links(b).find(n => n !== previous && n !== first);
      if (!next) break;
      order.push(next);
      previous = b;
      b = next;
    }
    if (order.length !== component.length) continue;

    const n = order.length;
    const bases = order.map(base);
    const wet = order.map(b => (world.waterMask?.[cellIndex(b.gridX, b.gridZ)] ?? 0) > 0);
    const ground = bases.map((b, i) => b + (wet[i] ? WATER_CLEARANCE : BED));
    const distance = (i: number, j: number) => {
      const d = Math.abs(i - j);
      return closed ? Math.min(d, n - d) : d;
    };
    // Never below the ground, never steeper than the grade: the upper envelope of all ramps
    const envelope = (h: number[]) => h.map((_, i) => Math.max(...h.map((g, j) => g - MAX_GRADE * distance(i, j))));
    // Short dips between two rises stay up on the viaduct instead of dipping down and back
    const raw = envelope(ground);
    const near = (i: number, dir: number) => {
      let best = -Infinity;
      for (let k = 1; k <= DIP_SPAN; k++) {
        const j = closed ? (i + dir * k + n) % n : i + dir * k;
        if (j >= 0 && j < n) best = Math.max(best, raw[j]);
      }
      return best;
    };
    const heights = envelope(raw.map((h, i) => Math.max(h, Math.min(near(i, -1), near(i, 1)))));
    const isStation = order.map(b => b.type === RAIL_STATION);

    const borders = closed ? n : n - 1;
    const borderY: number[] = [], slope: number[] = [];
    for (let i = 0; i < borders; i++) {
      const j = (i + 1) % n;
      const level = isStation[i] || isStation[j];
      const levelY = isStation[i] && isStation[j] ? (heights[i] + heights[j]) / 2 : isStation[i] ? heights[i] : heights[j];
      borderY.push(level ? levelY : (heights[i] + heights[j]) / 2);
      slope.push(level ? 0 : heights[j] - heights[i]);
    }

    const ports = order.map((b, i) => {
      const port = (other: PlacedBuilding | undefined, border: number): CoasterPort | undefined =>
        other ? { side: sideTo(b, other), height: borderY[border] - bases[i], slope: slope[border] } : undefined;
      const prev = i > 0 ? order[i - 1] : closed ? order[n - 1] : undefined;
      const next = i < n - 1 ? order[i + 1] : closed ? order[0] : undefined;
      let entry = port(prev, i > 0 ? i - 1 : n - 1);
      let exit = port(next, i);
      // Buffer stops: the line runs straight on to the tile edge
      const straight = b.type === RAIL_STATION ? railStationSides(b.rotation)
        : isRailCrossing(b) && alongPath(b, [1, 3]) && !alongPath(b, [0, 2]) ? [0, 2] : [3, 1];
      if (!entry && !exit) {
        entry = { side: straight[0], height: heights[i] - bases[i], slope: 0 };
        exit = { side: straight[1], height: heights[i] - bases[i], slope: 0 };
      }
      entry ??= { side: (exit!.side + 2) % 4, height: heights[i] - bases[i], slope: 0 };
      exit ??= { side: (entry.side + 2) % 4, height: heights[i] - bases[i], slope: 0 };
      return { entry, exit, real: { entry: Boolean(prev), exit: Boolean(next) } };
    });

    const owner = order.find(b => b.type === RAIL_STATION);
    const stops = order.flatMap((b, i) => (b.type === RAIL_STATION ? [i] : []));
    // An open line with a single station turns round at its far end
    if (!closed && stops.length === 1 && n > 1) stops.push(stops[0] < n / 2 ? n - 1 : 0);
    stops.sort((a, b) => a - b);

    order.forEach((b, i) => {
      const ownerIndex = owner ? order.indexOf(owner) : -1;
      result.set(b.id, {
        height: heights[i] - bases[i],
        entry: ports[i].entry,
        exit: ports[i].exit,
        openEntry: !ports[i].real.entry,
        openExit: !ports[i].real.exit,
        seed: (owner ?? first).seed,
        ...(b === owner && n > 1 ? {
          train: {
            closed,
            stops,
            stations: stops.map(k => (order[k].type === RAIL_STATION ? order[k].id : null)),
            segments: order.map((t, k) => ({
              dx: t.gridX - b.gridX, dz: t.gridZ - b.gridZ, dy: bases[k] - bases[ownerIndex],
              entry: ports[k].entry, exit: ports[k].exit
            }))
          }
        } : {})
      });
    });
  }
  return result;
}

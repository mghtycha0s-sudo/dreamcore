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
  entry?: CoasterPort;
  exit?: CoasterPort;
  seed: number;
  /** The line's first station carries the train: every tile, relative to it. */
  train?: { closed: boolean; segments: CoasterSegment[]; stops: number[]; stations: (string | null)[] };
}

interface RailGrid {
  cellIndex: (x: number, z: number) => number;
  isInsideGrid: (x: number, z: number) => boolean;
}

type RailTile = Pick<PlacedBuilding, 'type' | 'gridX' | 'gridZ' | 'rotation'>;

export function isRailModule(type: string | null | undefined): boolean {
  return type === RAIL_TRACK || type === RAIL_STATION;
}

/** A station lies across the line; its platform faces the front. */
export function railStationSides(rotation: number): [number, number] {
  return [(3 + rotation) % 4, (1 + rotation) % 4];
}

function accepts(tile: RailTile, side: number): boolean {
  return tile.type !== RAIL_STATION || railStationSides(tile.rotation).includes(side);
}

function linked(a: RailTile, side: number, b: RailTile | undefined): boolean {
  return Boolean(b && isRailModule(b.type) && accepts(a, side) && accepts(b, (side + 2) % 4));
}

export function railPlacementProblem(
  type: string, gx: number, gz: number, rotation: number, occupancy: ReadonlyMap<number, PlacedBuilding>,
  { cellIndex, isInsideGrid }: RailGrid
): string | undefined {
  if (!isRailModule(type)) return undefined;
  const placed: RailTile = { type, gridX: gx, gridZ: gz, rotation };
  const start = cellIndex(gx, gz);
  const at = (x: number, z: number) => {
    if (!isInsideGrid(x, z)) return undefined;
    const index = cellIndex(x, z);
    return index === start ? placed : occupancy.get(index);
  };
  // Only this tile and its neighbours can gain a third branch
  for (const tile of [placed, ...COASTER_SIDES.map(([dx, dz]) => at(gx + dx, gz + dz))]) {
    if (!tile || !isRailModule(tile.type)) continue;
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
      const straight = b.type === RAIL_STATION ? railStationSides(b.rotation) : [3, 1];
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
        entry: ports[i].real.entry ? ports[i].entry : undefined,
        exit: ports[i].real.exit ? ports[i].exit : undefined,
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

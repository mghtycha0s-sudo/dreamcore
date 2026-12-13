import * as THREE from 'three';
import type { PlacedBuilding, WorldSnapshot } from '../state/worldState';

// ---------------------------------------------------------------------------
// Free-build roller coaster: one station plus track tiles drawn like paths.
// A closed circuit through the station gets a lift hill after the platform,
// then rolling drops back down to a flat brake run into the station.
// ---------------------------------------------------------------------------

export const COASTER_STATION = 'park_coaster_station';
export const COASTER_TRACK = 'park_coaster_track';
export const COASTER_LOOP = 'park_coaster_loop';

/** Grid sides in resolver order: N, E, S, W. */
export const COASTER_SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

/** Where the train crosses a tile border: height above the tile's own base, rise per tile along the ride. */
export interface CoasterPort { side: number; height: number; slope: number }

export interface CoasterSegment { dx: number; dz: number; dy: number; entry: CoasterPort; exit: CoasterPort; loop?: boolean }

export interface CoasterRoute {
  /** Track height above the tile's base at its centre. */
  height: number;
  entry?: CoasterPort;
  exit?: CoasterPort;
  closed: boolean;
  seed: number;
  /** The circuit's station was built as „Schienenband“: every piece draws the rosé band. */
  ribbon?: boolean;
  /** Station of a closed circuit: every tile from the station on, relative to the station tile. */
  circuit?: CoasterSegment[];
  /** Tiles 1..liftEnd of the circuit are the chain lift. */
  liftEnd?: number;
}

interface CoasterGrid {
  cellIndex: (x: number, z: number) => number;
  isInsideGrid: (x: number, z: number) => boolean;
}

type CoasterTile = Pick<PlacedBuilding, 'type' | 'gridX' | 'gridZ' | 'rotation'>;

export function isCoasterModule(type: string | null | undefined): boolean {
  return type === COASTER_STATION || isCoasterTrack(type);
}

/** Pieces that can be painted over each other: plain track and loops. */
export function isCoasterTrack(type: string | null | undefined): boolean {
  return type === COASTER_TRACK || type === COASTER_LOOP;
}

/** Track sides of the station: the train runs across it, the platform faces the front. */
export function stationSides(rotation: number): [entry: number, exit: number] {
  return [(3 + rotation) % 4, (1 + rotation) % 4];
}

function accepts(tile: CoasterTile, side: number): boolean {
  return tile.type !== COASTER_STATION || stationSides(tile.rotation).includes(side);
}

function linked(a: CoasterTile, side: number, b: CoasterTile | undefined): boolean {
  return Boolean(b && isCoasterModule(b.type) && accepts(a, side) && accepts(b, (side + 2) % 4));
}

export function coasterPlacementProblem(
  type: string, gx: number, gz: number, rotation: number, occupancy: ReadonlyMap<number, PlacedBuilding>,
  { cellIndex, isInsideGrid }: CoasterGrid
): string | undefined {
  if (!isCoasterModule(type)) return undefined;
  const placed: CoasterTile = { type, gridX: gx, gridZ: gz, rotation };
  const start = cellIndex(gx, gz);
  const at = (x: number, z: number) => {
    if (!isInsideGrid(x, z)) return undefined;
    const index = cellIndex(x, z);
    return index === start ? placed : occupancy.get(index);
  };
  const pending: CoasterTile[] = [placed];
  const seen = new Set<number>([start]);
  let stations = 0;
  for (const tile of pending) {
    if (tile.type === COASTER_STATION) stations++;
    const linkedSides: number[] = [];
    COASTER_SIDES.forEach(([dx, dz], side) => {
      const next = at(tile.gridX + dx, tile.gridZ + dz);
      if (!linked(tile, side, next)) return;
      linkedSides.push(side);
      const index = cellIndex(next!.gridX, next!.gridZ);
      if (seen.has(index)) return;
      seen.add(index);
      pending.push(next!);
    });
    if (linkedSides.length > 2) return 'Hier würde sich die Achterbahn verzweigen';
    if (tile.type === COASTER_LOOP && linkedSides.length === 2 && (linkedSides[0] + 2) % 4 !== linkedSides[1]) {
      return 'Ein Looping braucht ein gerades Schienenstück';
    }
  }
  if (stations > 1) return 'Eine Achterbahn hat genau eine Station';
  return undefined;
}

const UP = new THREE.Vector3(0, 1, 0);

/** A vertical loop across a straight tile, leaning a little sideways so the track clears itself. */
class LoopCurve extends THREE.Curve<THREE.Vector3> {
  constructor(
    private dir: THREE.Vector3, private right: THREE.Vector3,
    private y0: number, private y1: number, private offset: THREE.Vector3
  ) { super(); }

  getPoint(s: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = 2 * Math.PI * s;
    const along = -0.5 + s + LOOP_RADIUS * Math.sin(a);
    const lateral = 0.36 * Math.sin(a) * Math.sin(Math.PI * s);
    const y = this.y0 + (this.y1 - this.y0) * s + LOOP_RADIUS * (1 - Math.cos(a));
    return target.set(
      this.dir.x * along + this.right.x * lateral, y, this.dir.z * along + this.right.z * lateral
    ).add(this.offset);
  }
}

export const LOOP_RADIUS = 0.4;

/** Sideways axis of a loop entered from `entrySide`: stays fixed all the way round. */
export function loopRight(entrySide: number): THREE.Vector3 {
  const [ix, iz] = COASTER_SIDES[entrySide];
  return new THREE.Vector3().crossVectors(UP, new THREE.Vector3(-ix, 0, -iz)).normalize();
}

export function isLoopPiece(entry: CoasterPort, exit: CoasterPort): boolean {
  return exit.side === (entry.side + 2) % 4;
}

/** The track inside one tile, centred on the tile, heights above its base. */
export function coasterCurve(entry: CoasterPort, exit: CoasterPort, offset?: THREE.Vector3, loop = false): THREE.Curve<THREE.Vector3> {
  if (loop && isLoopPiece(entry, exit)) {
    const [ix, iz] = COASTER_SIDES[entry.side];
    return new LoopCurve(new THREE.Vector3(-ix, 0, -iz), loopRight(entry.side), entry.height, exit.height,
      offset ?? new THREE.Vector3());
  }
  const handle = 0.3;
  const [ix, iz] = COASTER_SIDES[entry.side];
  const [ox, oz] = COASTER_SIDES[exit.side];
  const points = [
    new THREE.Vector3(ix * 0.5, entry.height, iz * 0.5),
    new THREE.Vector3(ix * (0.5 - handle), entry.height + entry.slope * handle, iz * (0.5 - handle)),
    new THREE.Vector3(ox * (0.5 - handle), exit.height - exit.slope * handle, oz * (0.5 - handle)),
    new THREE.Vector3(ox * 0.5, exit.height, oz * 0.5)
  ];
  if (offset) points.forEach(p => p.add(offset));
  return new THREE.CubicBezierCurve3(points[0], points[1], points[2], points[3]);
}

const STATION_HEIGHT = 0.16;

export function resolveCoasterRoutes(
  world: Pick<WorldSnapshot, 'buildings'> & Partial<Pick<WorldSnapshot, 'levelMask'>>,
  { cellIndex, isInsideGrid }: CoasterGrid,
  terraceTopY: (level: number) => number
): Map<string, CoasterRoute> {
  const result = new Map<string, CoasterRoute>();
  const tiles = world.buildings.filter(b => isCoasterModule(b.type));
  const byCell = new Map(tiles.map(b => [cellIndex(b.gridX, b.gridZ), b]));
  const links = (b: PlacedBuilding) => COASTER_SIDES.flatMap(([dx, dz], side) => {
    const x = b.gridX + dx, z = b.gridZ + dz;
    const next = isInsideGrid(x, z) ? byCell.get(cellIndex(x, z)) : undefined;
    return next && linked(b, side, next) ? [{ next, side }] : [];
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
      for (const { next } of links(b)) {
        if (seen.has(next.id)) continue;
        seen.add(next.id);
        component.push(next);
      }
    }
    if (component.some(b => links(b).length > 2)) continue;

    // Walk the chain in riding direction: out of the station's exit side.
    const station = component.find(b => b.type === COASTER_STATION);
    const follow = (from: PlacedBuilding, first: PlacedBuilding | undefined) => {
      const chain: PlacedBuilding[] = [];
      let previous = from;
      for (let b = first; b && b !== station && !chain.includes(b);) {
        chain.push(b);
        const next: PlacedBuilding | undefined = links(b).map(l => l.next).find(n => n !== previous);
        previous = b;
        b = next;
      }
      return chain;
    };
    let order: PlacedBuilding[];
    let closed = false;
    if (station) {
      const [entrySide, exitSide] = stationSides(station.rotation);
      const out = links(station).find(l => l.side === exitSide)?.next;
      const back = links(station).find(l => l.side === entrySide)?.next;
      const forward = follow(station, out);
      const last = forward.at(-1);
      closed = Boolean(last && back === last && forward.length + 1 === component.length);
      order = closed ? [station, ...forward] : [...follow(station, back).reverse(), station, ...forward];
    } else {
      const end = component.find(b => links(b).length <= 1) ?? component[0];
      order = [end, ...follow(end, links(end)[0]?.next)];
    }
    if (!order.every(b => component.includes(b)) || new Set(order).size !== order.length) continue;

    const n = order.length;
    const bases = order.map(base);
    const stationIndex = station ? order.indexOf(station) : -1;
    const flat = (stationIndex >= 0 ? bases[stationIndex] : Math.min(...bases)) + STATION_HEIGHT;
    const heights = bases.map(b => Math.max(flat, b + STATION_HEIGHT));
    let liftEnd: number | undefined;
    if (closed && n >= 4) {
      // Chain lift to the summit, a deep first drop, then camelback hills that
      // lose height towards the brake run before the station.
      liftEnd = Math.max(2, Math.min(7, Math.round(n * 0.28)));
      const peak = flat + Math.min(3.2, 0.9 + 0.32 * liftEnd + 0.04 * n);
      const rest = n - liftEnd;
      const hills = Math.max(1, Math.round(rest / 4));
      for (let i = 1; i < n; i++) {
        if (i <= liftEnd) heights[i] = flat + (peak - flat) * (i / liftEnd);
        else {
          const u = (i - liftEnd) / rest;
          const wave = 0.5 + 0.5 * Math.cos(2 * Math.PI * u * hills);
          heights[i] = flat + 0.06 + (peak - flat) * Math.pow(1 - u, 0.8) * wave * (i === n - 1 ? 0 : 1);
        }
      }
    }
    // Loops sit low in a valley, entered and left level
    const isLoop = order.map(b => b.type === COASTER_LOOP);
    order.forEach((_, i) => { if (isLoop[i]) heights[i] = Math.min(heights[i], flat + 0.12); });
    for (let i = 0; i < n; i++) heights[i] = Math.max(heights[i], bases[i] + (i === stationIndex ? STATION_HEIGHT : 0.2));

    // Borders i|i+1 (and the closing border n-1|0 on a circuit)
    const borders = closed ? n : n - 1;
    const borderY: number[] = [], slope: number[] = [];
    for (let i = 0; i < borders; i++) {
      const j = (i + 1) % n;
      const level = (k: number) => k === stationIndex || isLoop[k];
      const touchesStation = level(i) || level(j);
      const levelY = level(i) && level(j) ? (heights[i] + heights[j]) / 2 : level(i) ? heights[i] : heights[j];
      borderY.push(touchesStation ? levelY : Math.max((heights[i] + heights[j]) / 2, bases[i] + 0.12, bases[j] + 0.12));
      slope.push(touchesStation ? 0 : Math.max(-1.6, Math.min(1.6, heights[j] - heights[i])));
    }

    const ports = order.map((b, i) => {
      const port = (other: PlacedBuilding | undefined, border: number): CoasterPort | undefined =>
        other && border >= 0 && border < borders
          ? { side: sideTo(b, other), height: borderY[border] - bases[i], slope: slope[border] }
          : undefined;
      const prev = i > 0 ? order[i - 1] : closed ? order[n - 1] : undefined;
      const next = i < n - 1 ? order[i + 1] : closed ? order[0] : undefined;
      return { entry: port(prev, i > 0 ? i - 1 : n - 1), exit: port(next, i) };
    });

    order.forEach((b, i) => {
      result.set(b.id, {
        height: heights[i] - bases[i], closed, seed: (station ?? order[0]).seed, ...ports[i],
        ribbon: station?.design === 'ribbon' || undefined,
        ...(b === station && closed ? {
          liftEnd,
          circuit: order.map((t, k) => ({
            dx: t.gridX - b.gridX, dz: t.gridZ - b.gridZ, dy: bases[k] - bases[0],
            entry: ports[k].entry!, exit: ports[k].exit!, loop: isLoop[k] || undefined
          }))
        } : {})
      });
    });
  }
  return result;
}

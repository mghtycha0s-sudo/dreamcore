import type { PlacedBuilding, WorldSnapshot } from '../state/worldState';

export const SLIDE_TOWER = 'park_slide_tower';
export const SLIDE_CHANNEL = 'park_slide_channel';
export const SLIDE_TUBE = 'park_slide_tube';
export const SLIDE_POOL = 'park_slide_pool';
export const SLIDE_LARGE_POOL = 'park_slide_large_pool';
/** Swimming pool tile, drawn like paths; neighbouring tiles form one basin. Slides can end in it. */
export const POOL_TILE = 'pool_basin';
export const DIVING_TOWER = 'pool_diving_tower';

export const SLIDE_SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
export interface SlidePort { side: number; height: number; grade: number }
export interface SlideRoute {
  height: number;
  entry?: SlidePort;
  exit?: SlidePort;
  flowing: boolean;
  seed: number;
  /** Tower of a working slide: building ids from the tower down to the pool. */
  order?: string[];
  /** Tower of a working slide that ends in a swimming pool: that pool tile's id. */
  sink?: string;
  /** Last piece of a slide that pours into a swimming pool tile on grid side `side`. */
  outlet?: { poolId: string; side: number };
}
interface SlideGrid {
  cellIndex: (x: number, z: number) => number;
  isInsideGrid: (x: number, z: number) => boolean;
}

export function isSlideModule(type: string | undefined): boolean {
  return isSlideTrack(type) || type === SLIDE_TOWER || isSlidePool(type);
}

export function isSlideTrack(type: string | null | undefined): boolean {
  return type === SLIDE_CHANNEL || type === SLIDE_TUBE;
}

function isSlidePool(type: string | undefined): boolean {
  return type === SLIDE_POOL || type === SLIDE_LARGE_POOL;
}

type SlideTile = Pick<PlacedBuilding, 'type' | 'gridX' | 'gridZ' | 'rotation'>;

/** The large basin has one visible inlet on its rotating outer edge. */
export function slideInlet(tile: SlideTile): { x: number; z: number; side?: number } {
  const { gridX, gridZ, type, rotation } = tile;
  if (type !== SLIDE_LARGE_POOL) return { x: gridX, z: gridZ };
  return {
    x: gridX + Number(rotation === 1 || rotation === 2),
    z: gridZ + Number(rotation === 2 || rotation === 3),
    side: rotation
  };
}

function acceptsSide(inlet: ReturnType<typeof slideInlet>, side: number): boolean {
  return inlet.side === undefined || inlet.side === side;
}

export function slidePlacementProblem(
  type: string, gx: number, gz: number, rotation: number, occupancy: ReadonlyMap<number, PlacedBuilding>,
  { cellIndex, isInsideGrid }: SlideGrid
): string | undefined {
  if (!isSlideModule(type)) return undefined;
  const placed = { type, gridX: gx, gridZ: gz, rotation };
  const inlet = slideInlet(placed);
  const start = cellIndex(inlet.x, inlet.z);
  const pending: SlideTile[] = [placed];
  const seen = new Set<number>([start]);
  let edges = 0;
  let towers = 0;
  let pools = 0;
  for (const tile of pending) {
    const port = slideInlet(tile);
    if (tile.type === SLIDE_TOWER) towers++;
    if (isSlidePool(tile.type)) pools++;
    let degree = 0;
    for (let side = 0; side < SLIDE_SIDES.length; side++) {
      if (!acceptsSide(port, side)) continue;
      const [dx, dz] = SLIDE_SIDES[side];
      const nx = port.x + dx, nz = port.z + dz, index = cellIndex(nx, nz);
      if (!isInsideGrid(nx, nz)) continue;
      const next = index === start ? placed : occupancy.get(index);
      if (!next || !isSlideModule(next.type)) continue;
      const target = slideInlet(next);
      if (target.x !== nx || target.z !== nz || !acceptsSide(target, (side + 2) % 4)) continue;
      degree++;
      if (seen.has(index)) continue;
      seen.add(index);
      pending.push(next);
    }
    if (degree > (isSlideTrack(tile.type) ? 2 : 1)) return 'Hier würde sich die Rutsche verzweigen';
    edges += degree;
  }
  if (towers > 1 || pools > 1) return 'Eine Rutsche hat genau einen Turm und einen Auslauf';
  if (edges >= seen.size * 2) return 'Eine Wasserrutsche braucht ein Ende';
  return undefined;
}

export function resolveSlideRoutes(
  world: Pick<WorldSnapshot, 'buildings'> & Partial<Pick<WorldSnapshot, 'levelMask'>>,
  { cellIndex, isInsideGrid }: SlideGrid,
  terraceTopY: (level: number) => number
): Map<string, SlideRoute> {
  const result = new Map<string, SlideRoute>();
  const tiles = world.buildings.filter(b => isSlideModule(b.type));
  const byCell = new Map(tiles.map(b => {
    const inlet = slideInlet(b);
    return [cellIndex(inlet.x, inlet.z), b];
  }));
  const neighbours = (b: PlacedBuilding) => {
    const inlet = slideInlet(b);
    return SLIDE_SIDES.flatMap(([dx, dz], side) => {
      const x = inlet.x + dx, z = inlet.z + dz;
      const next = acceptsSide(inlet, side) && isInsideGrid(x, z) ? byCell.get(cellIndex(x, z)) : undefined;
      return next && acceptsSide(slideInlet(next), (side + 2) % 4) ? [next] : [];
    });
  };
  const pools = new Map(world.buildings.filter(b => b.type === POOL_TILE).map(b => [cellIndex(b.gridX, b.gridZ), b]));
  const levelAt = (b: PlacedBuilding) => world.levelMask?.[cellIndex(b.gridX, b.gridZ)] ?? 0;
  const seen = new Set<string>();
  for (const tile of tiles) {
    if (seen.has(tile.id)) continue;
    const component = [tile];
    seen.add(tile.id);
    for (const b of component) {
      for (const neighbor of neighbours(b)) {
        if (seen.has(neighbor.id)) continue;
        seen.add(neighbor.id);
        component.push(neighbor);
      }
    }
    if (component.some(b => neighbours(b).length > (isSlideTrack(b.type) ? 2 : 1))) continue;
    const first = component.find(b => b.type === SLIDE_TOWER) ??
      component.filter(b => !isSlidePool(b.type) && neighbours(b).length <= 1)
        .sort((a, b) => cellIndex(a.gridX, a.gridZ) - cellIndex(b.gridX, b.gridZ))[0] ?? tile;
    const order = [first];
    let previous: PlacedBuilding | undefined;
    for (let b = first; order.length < component.length;) {
      const next = neighbours(b).find(candidate => candidate !== previous && candidate !== first);
      if (!next) break;
      order.push(next);
      previous = b;
      b = next;
    }
    let last = order.at(-1)!;
    // A slide that runs out next to a swimming pool pours into it: straight on if it can
    let outlet: { pool: PlacedBuilding; side: number } | undefined;
    if (first.type === SLIDE_TOWER && order.length === component.length && !isSlidePool(last.type)) {
      const before = order.at(-2);
      const back = before ? SLIDE_SIDES.findIndex(([dx, dz]) => last.gridX + dx === before.gridX && last.gridZ + dz === before.gridZ) : -1;
      const tries = back >= 0 ? [(back + 2) % 4, (back + 1) % 4, (back + 3) % 4] : [0, 1, 2, 3];
      for (const side of tries) {
        const [dx, dz] = SLIDE_SIDES[side];
        const x = last.gridX + dx, z = last.gridZ + dz;
        const pool = isInsideGrid(x, z) ? pools.get(cellIndex(x, z)) : undefined;
        if (pool && levelAt(pool) <= levelAt(last)) { outlet = { pool, side }; break; }
      }
    }
    const chain = outlet ? [...order, outlet.pool] : order;
    last = chain.at(-1)!;
    const flowing = first.type === SLIDE_TOWER && (isSlidePool(last.type) || Boolean(outlet)) && order.length === component.length;
    const bases = chain.map(b => terraceTopY(world.levelMask?.[cellIndex(b.gridX, b.gridZ)] ?? 0));
    const drop = Math.min(0.13, 1.35 / Math.max(1, chain.length - 1));
    const heights = new Array<number>(chain.length);
    // Into a (sunk) pool tile the chute ends just above its coping
    heights[chain.length - 1] = bases.at(-1)! + (isSlidePool(last.type) ? 0.145 : outlet ? 0.16 : 0.27);
    for (let i = chain.length - 2; i >= 0; i--) {
      heights[i] = Math.max(bases[i] + 0.22, heights[i + 1] + drop);
    }
    if (first.type === SLIDE_TOWER) {
      const extra = Math.max(0, bases[0] + 1.52 - heights[0]);
      heights.forEach((y, i) => { heights[i] = y + extra * (1 - i / Math.max(1, chain.length - 1)); });
    }
    const borderHeights = chain.slice(1).map((_, i) =>
      Math.max((heights[i] + heights[i + 1]) / 2, bases[i] + 0.09, bases[i + 1] + 0.09)
    );
    order.forEach((b, i) => {
      const port = (other: PlacedBuilding | undefined, border: number): SlidePort | undefined => {
        if (!other) return undefined;
        const from = slideInlet(b), to = slideInlet(other);
        const side = SLIDE_SIDES.findIndex(([dx, dz]) => from.x + dx === to.x && from.z + dz === to.z);
        const height = borderHeights[border];
        const grade = Math.max(0, Math.min(1.05, 2 * (heights[border] - height), 2 * (height - heights[border + 1])));
        return { side, height: height - bases[i], grade };
      };
      const end = i === order.length - 1 && outlet ? outlet : undefined;
      result.set(b.id, {
        height: heights[i] - bases[i], seed: first.seed, flowing,
        entry: port(chain[i - 1], i - 1), exit: port(chain[i + 1], i),
        ...(i === 0 && flowing ? { order: order.map(t => t.id) } : {}),
        ...(i === 0 && flowing && outlet ? { sink: outlet!.pool.id } : {}),
        ...(end ? { outlet: { poolId: end.pool.id, side: end.side } } : {})
      });
    });
  }
  return result;
}

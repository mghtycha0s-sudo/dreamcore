import type { PlacedBuilding, WorldSnapshot } from '../state/worldState';

export const SLIDE_TOWER = 'park_slide_tower';
export const SLIDE_CHANNEL = 'park_slide_channel';
export const SLIDE_TUBE = 'park_slide_tube';
export const SLIDE_POOL = 'park_slide_pool';

export const SLIDE_SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
export interface SlidePort { side: number; height: number }
export interface SlideRoute {
  height: number;
  entry?: SlidePort;
  exit?: SlidePort;
  flowing: boolean;
  seed: number;
}
interface SlideGrid {
  cellIndex: (x: number, z: number) => number;
  isInsideGrid: (x: number, z: number) => boolean;
}

export function isSlideModule(type: string | undefined): boolean {
  return isSlideTrack(type) || type === SLIDE_TOWER || type === SLIDE_POOL;
}

export function isSlideTrack(type: string | null | undefined): boolean {
  return type === SLIDE_CHANNEL || type === SLIDE_TUBE;
}

export function slidePlacementProblem(
  type: string, gx: number, gz: number, occupancy: ReadonlyMap<number, PlacedBuilding>,
  { cellIndex, isInsideGrid }: SlideGrid
): string | undefined {
  if (!isSlideModule(type)) return undefined;
  const start = cellIndex(gx, gz);
  const pending: [number, number][] = [[gx, gz]];
  const seen = new Set<number>([start]);
  let edges = 0;
  let towers = 0;
  let pools = 0;
  for (const [x, z] of pending) {
    const tile = cellIndex(x, z);
    const current = tile === start ? type : occupancy.get(tile)?.type;
    if (current === SLIDE_TOWER) towers++;
    if (current === SLIDE_POOL) pools++;
    let degree = 0;
    for (const [dx, dz] of SLIDE_SIDES) {
      const nx = x + dx, nz = z + dz, index = cellIndex(nx, nz);
      if (!isInsideGrid(nx, nz) || (index !== start && !isSlideModule(occupancy.get(index)?.type))) continue;
      degree++;
      if (seen.has(index)) continue;
      seen.add(index);
      pending.push([nx, nz]);
    }
    if (degree > (isSlideTrack(current) ? 2 : 1)) return 'Hier würde sich die Rutsche verzweigen';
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
  const byCell = new Map(tiles.map(b => [cellIndex(b.gridX, b.gridZ), b]));
  const neighbours = (b: PlacedBuilding) => SLIDE_SIDES.flatMap(([dx, dz]) => {
    const x = b.gridX + dx, z = b.gridZ + dz;
    const adjacent = isInsideGrid(x, z) ? byCell.get(cellIndex(x, z)) : undefined;
    return adjacent ? [adjacent] : [];
  });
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
      component.filter(b => b.type !== SLIDE_POOL && neighbours(b).length <= 1)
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
    const last = order.at(-1)!;
    const flowing = first.type === SLIDE_TOWER && last.type === SLIDE_POOL && order.length === component.length;
    const bases = order.map(b => terraceTopY(world.levelMask?.[cellIndex(b.gridX, b.gridZ)] ?? 0));
    const drop = Math.min(0.13, 1.35 / Math.max(1, order.length - 1));
    const heights = new Array<number>(order.length);
    heights[order.length - 1] = bases.at(-1)! + (last.type === SLIDE_POOL ? 0.145 : 0.27);
    for (let i = order.length - 2; i >= 0; i--) {
      heights[i] = Math.max(bases[i] + 0.22, heights[i + 1] + drop);
    }
    if (first.type === SLIDE_TOWER) {
      const extra = Math.max(0, bases[0] + 1.52 - heights[0]);
      heights.forEach((y, i) => { heights[i] = y + extra * (1 - i / Math.max(1, order.length - 1)); });
    }
    const borderHeights = order.slice(1).map((_, i) =>
      Math.max((heights[i] + heights[i + 1]) / 2, bases[i] + 0.09, bases[i + 1] + 0.09)
    );
    order.forEach((b, i) => {
      const port = (other: PlacedBuilding | undefined, border: number): SlidePort | undefined => {
        if (!other) return undefined;
        const side = SLIDE_SIDES.findIndex(([dx, dz]) => b.gridX + dx === other.gridX && b.gridZ + dz === other.gridZ);
        return { side, height: borderHeights[border] - bases[i] };
      };
      result.set(b.id, {
        height: heights[i] - bases[i], seed: first.seed, flowing,
        entry: port(order[i - 1], i - 1), exit: port(order[i + 1], i)
      });
    });
  }
  return result;
}

import { GRID_SIZE } from '../state/worldState';

export interface BrushPoint {
  x: number;
  z: number;
  screenX: number;
  screenY: number;
}

// The orthographic projection is linear. Clip the same pointer segment against
// the canvas and the playable grid before visiting its tile crossings.
export function crossedTiles(start: BrushPoint, end: BrushPoint): { gx: number; gz: number }[] {
  let enter = 0, leave = 1;
  const clip = (a: number, b: number, low: number, high: number) => {
    if (a === b) return a >= low && a <= high;
    const t0 = (low - a) / (b - a), t1 = (high - a) / (b - a);
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
    return enter <= leave;
  };
  const last = GRID_SIZE - 1e-8; // Upper grid boundaries belong to the next (off-map) tile.
  if (!clip(start.screenX, end.screenX, -1, 1) || !clip(start.screenY, end.screenY, -1, 1) ||
      !clip(start.x, end.x, 0, last) || !clip(start.z, end.z, 0, last)) return [];

  const dx = end.x - start.x, dz = end.z - start.z;
  const tile = (v: number) => Math.min(GRID_SIZE - 1, Math.max(0, Math.floor(v)));
  let gx = tile(start.x + enter * dx), gz = tile(start.z + enter * dz);
  const endX = tile(start.x + leave * dx), endZ = tile(start.z + leave * dz);
  const cells = [{ gx, gz }];
  while (gx !== endX || gz !== endZ) {
    const tx = gx === endX ? Infinity : (gx + (dx > 0 ? 1 : 0) - start.x) / dx;
    const tz = gz === endZ ? Infinity : (gz + (dz > 0 ? 1 : 0) - start.z) / dz;
    if (tx <= tz) gx += Math.sign(dx);
    else gz += Math.sign(dz);
    cells.push({ gx, gz });
  }
  return cells;
}

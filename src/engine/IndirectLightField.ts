import * as THREE from 'three';
import { cellIndex, GRID_SIZE, HALF_GRID, type WorldData } from '../state/worldState';
import { MOISTURE_TEX_SIZE, TERRAIN_SPAN } from './builders/terrainBuilder';
import { buildingRestMatrix } from './WaterLightField';
import { indirectFx } from './shaders/indirectLight';

const SIZE = 2 * MOISTURE_TEX_SIZE;
const STEP = TERRAIN_SPAN / SIZE;
const LAYER = SIZE * SIZE * 4;
const AQUA = new THREE.Color(0.06, 0.86, 1);

/** Two stacked RGBA planes, filtered in world XZ. The lower plane stores
 * plaster / pool colour and window coverage. The upper one stores their
 * premultiplied heights, meadow coverage and premultiplied meadow height. */
export class IndirectLightField {
  private readonly pixels = new Uint8Array(2 * LAYER);
  private readonly texture = new THREE.DataTexture(this.pixels, SIZE, 2 * SIZE);
  private readonly matrix = new THREE.Matrix4();
  private readonly point = new THREE.Vector3();
  private readonly bounds = new THREE.Box3();
  dirty = true;

  constructor() {
    this.texture.name = 'IndirectLightField';
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    indirectFx.uBounceMap.value = this.texture;
    indirectFx.uBounceSpan.value = TERRAIN_SPAN;
  }

  update(data: Readonly<WorldData>, buildings: THREE.Group, occupancy: ReadonlyMap<number, string>,
    groundAt: (x: number, z: number) => number): void {
    this.pixels.fill(0);
    // Sample the meadow only where it is exposed. A wall looks a little way
    // along its outward normal, so paths and adjoining houses mask the green.
    for (let z = 0; z < GRID_SIZE; z++) for (let x = 0; x < GRID_SIZE; x++) {
      const cell = cellIndex(x, z);
      if (data.waterMask[cell] || occupancy.has(cell)) continue;
      const wx = x - HALF_GRID, wz = z - HALF_GRID;
      const height = Math.round(255 * THREE.MathUtils.clamp(groundAt(wx + 0.5, wz + 0.5) / 4, 0, 1));
      const start = ((wz + TERRAIN_SPAN / 2) * SIZE + wx + TERRAIN_SPAN / 2) / STEP;
      for (let dz = 0; dz < 1 / STEP; dz++) for (let dx = 0; dx < 1 / STEP; dx++) {
        const i = LAYER + 4 * (start + dz * SIZE + dx);
        this.pixels[i + 2] = 255;
        this.pixels[i + 3] = height;
      }
    }

    buildings.traverse(node => {
      const color: THREE.Color | undefined = node.userData.bounceColor;
      const windows: number[] | undefined = node.userData.windowCenters;
      if (!color && !windows && !node.userData.waterSurface) return;
      buildingRestMatrix(node, buildings, this.matrix);
      if (color) {
        this.point.setFromMatrixPosition(this.matrix);
        this.stamp(this.point, 0.41, 0.41, 0.95, color);
      }
      if (windows) {
        for (let i = 0; i < windows.length; i += 3) {
          this.point.fromArray(windows, i).applyMatrix4(this.matrix);
          this.stamp(this.point, 0, 0, 0.96);
        }
      }
      if (node.userData.waterSurface && node instanceof THREE.Mesh) {
        const geometry = node.geometry;
        const oval = geometry instanceof THREE.CircleGeometry;
        if (!oval && !(geometry instanceof THREE.PlaneGeometry)) return;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const box = this.bounds.copy(geometry.boundingBox!).applyMatrix4(this.matrix);
        box.getCenter(this.point);
        this.stamp(this.point, box.max.x - this.point.x, box.max.z - this.point.z, 0.81, AQUA, oval);
      }
    });
    this.texture.needsUpdate = true;
    this.dirty = false;
  }

  // Keep the strongest contribution per channel group. A row of windows
  // should read as one soft pool of light, even in a densely built district.
  private stamp(p: THREE.Vector3, rx: number, rz: number, reach: number, color?: THREE.Color, oval = false): void {
    const cx = (p.x + TERRAIN_SPAN / 2) / STEP - 0.5, cz = (p.z + TERRAIN_SPAN / 2) / STEP - 0.5;
    const sx = (rx + reach) / STEP, sz = (rz + reach) / STEP;
    const height = THREE.MathUtils.clamp(p.y / 4, 0, 1);
    const peak = color ? Math.max(color.r, color.g, color.b, 0.01) : 1;
    const pixels = this.pixels;
    for (let z = Math.max(0, Math.ceil(cz - sz)); z <= Math.min(SIZE - 1, cz + sz); z++) {
      for (let x = Math.max(0, Math.ceil(cx - sx)); x <= Math.min(SIZE - 1, cx + sx); x++) {
        const dx = Math.abs(x - cx) * STEP, dz = Math.abs(z - cz) * STEP;
        const distance = oval
          ? Math.max(0, Math.hypot(dx / rx, dz / rz) - 1) * Math.min(rx, rz)
          : Math.hypot(Math.max(0, dx - rx), Math.max(0, dz - rz));
        if (distance >= reach) continue;
        const t = 1 - distance / reach;
        const strength = Math.round(255 * t * t * (3 - 2 * t));
        const i = 4 * (z * SIZE + x);
        if (color) {
          if (strength <= Math.max(pixels[i], pixels[i + 1], pixels[i + 2])) continue;
          pixels[i] = Math.round(strength * color.r / peak);
          pixels[i + 1] = Math.round(strength * color.g / peak);
          pixels[i + 2] = Math.round(strength * color.b / peak);
          pixels[LAYER + i] = Math.round(strength * height);
        } else if (strength > pixels[i + 3]) {
          pixels[i + 3] = strength;
          pixels[LAYER + i + 1] = Math.round(strength * height);
        }
      }
    }
  }

  dispose(): void {
    if (indirectFx.uBounceMap.value === this.texture) indirectFx.uBounceMap.value = null;
    this.texture.dispose();
  }
}

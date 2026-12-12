import * as THREE from 'three';
import { HALF_GRID, cellIndex, isInsideGrid, type WorldData } from '../state/worldState';
import { TERRAIN_SPAN, MOISTURE_TEX_SIZE, waterSurfaceY } from './builders/terrainBuilder';
import { waterLightFx } from './shaders/waterLight';

const SIZE = MOISTURE_TEX_SIZE * 2;
const STEP = TERRAIN_SPAN / SIZE;
const REACH = 5; // quarter-tile samples, faded out before the second row of houses

const local = new THREE.Matrix4();
const unit = new THREE.Vector3(1, 1, 1);

/** Source positions must not depend on the construction spring of the root. */
export function buildingRestMatrix(node: THREE.Object3D, buildings: THREE.Group, target: THREE.Matrix4): THREE.Matrix4 {
  target.identity();
  for (let obj: THREE.Object3D | null = node; obj && obj !== buildings; obj = obj.parent) {
    target.premultiply(local.compose(obj.position, obj.quaternion, obj.parent === buildings ? unit : obj.scale));
  }
  return target;
}

/** Local sources in world XZ. Red/green point to the nearest water, blue stores
 * its surface height premultiplied by the falloff in alpha for filtered banks. */
export class WaterLightField {
  private readonly sources = new Uint8Array(SIZE * SIZE);
  private readonly occupied = new Uint8Array(SIZE * SIZE);
  private readonly pixels = new Uint8Array(SIZE * SIZE * 4);
  private readonly texture = new THREE.DataTexture(this.pixels, SIZE, SIZE);
  private readonly bounds = new THREE.Box3();
  private readonly matrix = new THREE.Matrix4();
  dirty = true;

  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.name = 'WaterLightField';
    waterLightFx.uWaterLightSpan.value = TERRAIN_SPAN;
    waterLightFx.uWaterLightMap.value = this.texture;
  }

  update(data: Readonly<WorldData>, moisture: Uint8Array, pools: THREE.Object3D[], buildings: THREE.Group,
    occupancy: ReadonlyMap<number, string>): void {
    this.dirty = false;
    const sources = this.sources;
    for (let z = 0; z < SIZE; z++) {
      const gz = Math.floor((z + 0.5) * STEP - TERRAIN_SPAN / 2) + HALF_GRID;
      for (let x = 0; x < SIZE; x++) {
        const gx = Math.floor((x + 0.5) * STEP - TERRAIN_SPAN / 2) + HALF_GRID;
        const i = cellIndex(gx, gz);
        const inside = isInsideGrid(gx, gz);
        const raised = inside && data.waterMask[i] && data.levelMask[i] > 0;
        this.occupied[z * SIZE + x] = Number(inside && occupancy.has(i));
        const base = moisture[((z >> 1) * MOISTURE_TEX_SIZE + (x >> 1)) * 4 + 1] >= 128;
        sources[z * SIZE + x] = raised ? 1 + Math.round(100 * waterSurfaceY(data.levelMask[i])) : base ? 1 : 0;
      }
    }
    for (const pool of pools) {
      if (pool instanceof THREE.Mesh) this.stampPool(pool, buildings);
    }

    // Scatter only at edits. The strongest nearby source wins, so a long bank
    // or a large pool never adds more energy than a single patch of water.
    const pixels = this.pixels;
    pixels.fill(0);
    for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
      const source = sources[z * SIZE + x];
      if (!source) continue;
      for (let dz = -REACH + 1; dz < REACH; dz++) for (let dx = -REACH + 1; dx < REACH; dx++) {
        const tx = x + dx, tz = z + dz;
        if (tx < 0 || tz < 0 || tx >= SIZE || tz >= SIZE) continue;
        const i = 4 * (tz * SIZE + tx);
        const d2 = dx * dx + dz * dz;
        const strength = Math.round(255 * (1 - d2 / (REACH * REACH)));
        if (strength <= pixels[i + 3]) continue;
        // Keep the first half tile for recessed walls. Do not cast through a
        // dry occupied footprint to a second surface behind it.
        if (d2 > 4) {
          const middle = (z + Math.round(dz / 2)) * SIZE + x + Math.round(dx / 2);
          if (this.occupied[middle] && !sources[middle]) continue;
        }
        const norm = 127 / Math.sqrt(Math.max(1, d2));
        pixels[i] = 128 - Math.round(dx * norm);
        pixels[i + 1] = 128 - Math.round(dz * norm);
        pixels[i + 2] = Math.round((source - 1) * strength / 200);
        pixels[i + 3] = strength;
      }
    }
    this.texture.needsUpdate = true;
  }

  private stampPool(mesh: THREE.Mesh, buildings: THREE.Group): void {
    const geometry = mesh.geometry;
    const oval = geometry instanceof THREE.CircleGeometry;
    if (!oval && !(geometry instanceof THREE.PlaneGeometry)) return; // skip slides
    // Use the filled surface itself, excluding empty pools and the construction spring scale.
    buildingRestMatrix(mesh, buildings, this.matrix);
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = this.bounds.copy(geometry.boundingBox!).applyMatrix4(this.matrix);
    const cx = (box.min.x + box.max.x) * 0.5, cz = (box.min.z + box.max.z) * 0.5;
    const height = 1 + Math.round(box.max.y * 100);
    const offset = TERRAIN_SPAN / 2;
    for (let z = Math.floor((box.min.z + offset) / STEP); z < (box.max.z + offset) / STEP; z++) {
      for (let x = Math.floor((box.min.x + offset) / STEP); x < (box.max.x + offset) / STEP; x++) {
        const px = (x + 0.5) * STEP - offset, pz = (z + 0.5) * STEP - offset;
        if (px < box.min.x || px > box.max.x || pz < box.min.z || pz > box.max.z) continue;
        if (oval && ((px - cx) / (box.max.x - cx)) ** 2 + ((pz - cz) / (box.max.z - cz)) ** 2 > 1) continue;
        this.sources[z * SIZE + x] = height;
      }
    }
  }

  dispose(): void {
    if (waterLightFx.uWaterLightMap.value === this.texture) waterLightFx.uWaterLightMap.value = null;
    this.texture.dispose();
  }
}

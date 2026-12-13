import * as THREE from 'three';
import { withWaterLight } from './shaders/cloudShadow';
import {
  GRID_SIZE,
  HALF_GRID,
  WorldData,
  cellIndex,
  gridToWorldCenter,
  isInsideGrid
} from '../state/worldState';
import { DEFAULT_WORLD_PRESET, isNaturalWaterAt, type WorldPresetId } from '../state/worldPresets';
import { getBuildingDefinition, getEffectiveFootprint } from './buildingRegistry';
import { LEAF_TINTS, meadowReeds } from './builders/meadowPlants';
import {
  createWindMaterial,
  plantWind,
  reedPlumesGeometry,
  silverGrassGeometry
} from './builders/dreamVegetationBuilder';
import { DRY_LAND_HEIGHT, ISLAND_HALF } from './builders/terrainBuilder';
import { createRng, hashCoords, valueNoise2D } from '../utils/prng';

const BANK_DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const TILE_COUNT = GRID_SIZE * GRID_SIZE;
const WHITE = new THREE.Color(1, 1, 1);

const SILVER_GRASS_TINTS = [0xcbe4f6, 0xd7ebfb, 0xc8dbf4, 0xc7e8ef] as const;
const REED_PLUME_TINTS = [0xfbf0e4, 0xfbe6ec, 0xf1ebfa, 0xf8ecd9] as const;

// Stable pockets of growth along the shore. No dependence on the order of the
// buildings or on the number of unoccupied tiles.
function growthAt(x: number, z: number): number {
  return valueNoise2D(x * 0.39, z * 0.39, 1967);
}

/**
 * What grows on a bank tile: plain grass, silver grass with reeds, or nothing,
 * so that free stretches leave the glowing water rim visible. One owner per
 * tile, so the two kinds never double up.
 */
function shoreStyleAt(gx: number, gz: number, x: number, z: number): 'open' | 'grass' | 'silver' {
  if (growthAt(x, z) < 0.48) return 'open';
  const mix = 0.60 * valueNoise2D(x * 0.36 + 4.7, z * 0.36 - 9.2, 5303)
    + 0.40 * ((hashCoords(gx, gz, 5309) & 0xff) / 255);
  return mix >= 0.45 ? 'silver' : 'grass';
}

/** A tilted outcrop with a low shoulder and a sloping crest. The uneven rings
 * keep the silhouette broad without changing the underlying heightfield. */
function buildBluffPrototype(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const sides = 7;
  for (const [y, radius, lean] of [[-0.44, 0.73, 0], [0.49, 0.67, -0.02],
    [1.04, 0.47, 0.10], [1.39, 0.235, 0.19]]) {
    const start = positions.length / 3;
    for (let i = 0; i < sides; i++) {
      const angle = i * Math.PI * 2 / sides;
      const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
      positions.push(x + lean, y + x * 0.47 - z * 0.17, z * 0.78);
      if (!start) continue;
      const a = start + i, b = start + (i + 1) % sides;
      indices.push(a - sides, a, b - sides, b - sides, a, b);
    }
  }
  const top = positions.length / 3 - sides;
  for (let i = 1; i < sides - 1; i++) {
    indices.push(0, i, i + 1, top, top + i + 1, top + i);
  }
  const main = new THREE.BufferGeometry();
  main.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  main.setIndex(indices);
  main.computeVertexNormals();
  // Keep a hint of each stone face while softening the intersections.
  const rock = main.toNonIndexed();
  const smooth = rock.attributes.normal.array.slice();
  rock.computeVertexNormals();
  const normals = rock.attributes.normal;
  for (let i = 0; i < smooth.length; i++) normals.array[i] = 0.44 * normals.array[i] + 0.56 * smooth[i];
  rock.normalizeNormals();
  return rock;
}

// Keep active instances packed. Removing one only relocates the last instance.
class PropSlots {
  private owners: string[] = [];
  private slots = new Map<string, Set<number>>();
  private matrix = new THREE.Matrix4();
  private color = new THREE.Color();

  constructor(readonly mesh: THREE.InstancedMesh) {}

  add(owner: string, matrix: THREE.Matrix4, color?: THREE.Color): void {
    if (this.mesh.count >= this.mesh.instanceMatrix.count) return;
    const index = this.mesh.count++;
    this.owners.push(owner);
    const indices = this.slots.get(owner) ?? new Set<number>();
    indices.add(index);
    this.slots.set(owner, indices);
    this.mesh.setMatrixAt(index, matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.setColorAt(index, color ?? WHITE);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  remove(owner: string): void {
    const indices = this.slots.get(owner);
    if (!indices) return;
    while (indices.size) {
      const index = indices.values().next().value!;
      indices.delete(index);
      const last = --this.mesh.count;
      const movedOwner = this.owners.pop()!;
      if (last === index) continue;
      this.owners[index] = movedOwner;
      const moved = this.slots.get(movedOwner)!;
      moved.delete(last);
      moved.add(index);
      this.mesh.getMatrixAt(last, this.matrix);
      this.mesh.setMatrixAt(index, this.matrix);
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) {
        this.mesh.getColorAt(last, this.color);
        this.mesh.setColorAt(index, this.color);
        this.mesh.instanceColor.needsUpdate = true;
      }
    }
    this.slots.delete(owner);
  }
}

/**
 * The small scenery the world brings along, as instanced meshes: rim crags,
 * boulders and the low shore plants. Trees and bushes are never scattered;
 * the player places them. Signatures avoid re-uploading unchanged instances
 * on every world edit.
 */
export class InstancedPropManager {
  private signatures = new Map<string, string>();
  private pools = new Map<THREE.InstancedMesh, PropSlots>();
  public readonly root = new THREE.Group();

  private grass: THREE.InstancedMesh;
  private silverGrass: THREE.InstancedMesh;
  private reedPlumes: THREE.InstancedMesh;
  private crags: THREE.InstancedMesh;
  private rocks: THREE.InstancedMesh;

  constructor() {
    const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, flatShading: true });
    this.injectGentleInstancedWind(grassMat, 0.04, 0.05);
    const shoreMat = createWindMaterial(0.036, 1.05, 'shore-v3', { roughness: 0.88, side: THREE.DoubleSide });
    const rockMat = withWaterLight(new THREE.MeshStandardMaterial({
      color: 0x908ba8, roughness: 0.96
    }));

    this.grass = this.makeInstanced(meadowReeds(), grassMat, TILE_COUNT);
    this.silverGrass = this.makeInstanced(silverGrassGeometry(), shoreMat, TILE_COUNT);
    this.reedPlumes = this.makeInstanced(reedPlumesGeometry(), shoreMat, TILE_COUNT);
    this.crags = this.makeInstanced(buildBluffPrototype(), rockMat, 260);
    this.rocks = this.makeInstanced(new THREE.DodecahedronGeometry(0.17), rockMat, TILE_COUNT * 2);
    this.root.add(this.crags, this.rocks, this.grass, this.silverGrass, this.reedPlumes);
  }

  private makeInstanced(geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number): THREE.InstancedMesh {
    const im = new THREE.InstancedMesh(geo, mat, capacity);
    im.count = 0;
    this.pools.set(im, new PropSlots(im));
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    // Allocate per-instance colours before the first draw compiles the program.
    im.setColorAt(0, new THREE.Color(1, 1, 1));
    return im;
  }

  private injectGentleInstancedWind(mat: THREE.MeshStandardMaterial, amp: number, heightStart: number): void {
    mat.customProgramCacheKey = () => `dream-prop-wind-${amp}-${heightStart}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = plantWind.uTime;
      shader.uniforms.uWindStrength = plantWind.uWindStrength;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
           uniform float uTime;
           uniform float uWindStrength;`)
        .replace('#include <project_vertex>', /* glsl */ `
          vec4 mvPosition = vec4( transformed, 1.0 );
          #ifdef USE_INSTANCING
            mvPosition = instanceMatrix * mvPosition;
            float phase = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 1.3;
            float hFactor = clamp((transformed.y - ${heightStart.toFixed(2)}) * 1.2, 0.0, 1.4);
            float gust = sin(uTime * (0.8 + uWindStrength * 1.2) + phase) * (${amp.toFixed(4)} * (0.4 + uWindStrength));
            mvPosition.x += gust * hFactor;
            mvPosition.z += cos(uTime * 0.7 + phase) * gust * 0.6 * hFactor;
          #endif
          mvPosition = modelViewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;
          `);
    };
  }

  /** Advances the wind of every plant, the placed trees included. */
  public update(elapsed: number, windStrength: number): void {
    plantWind.uTime.value = elapsed;
    plantWind.uWindStrength.value = windStrength;
  }

  public setShoreGrassVisible(visible: boolean): void {
    this.grass.visible = visible;
    this.silverGrass.visible = visible;
    this.reedPlumes.visible = visible;
  }

  public rebuild(
    world: WorldData,
    occupancyMap: Map<number, unknown>,
    ground: (x: number, z: number) => number = () => DRY_LAND_HEIGHT,
    preset: WorldPresetId = DEFAULT_WORLD_PRESET
  ): void {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const next = new Map<string, string>();
    const changed = (id: string, signature: string) => {
      next.set(id, signature);
      if (this.signatures.get(id) === signature) return false;
      for (const pool of this.pools.values()) pool.remove(id);
      return true;
    };
    const put = (mesh: THREE.InstancedMesh, owner: string, x: number, z: number,
      yaw: number, sx: number, sy: number, sz: number, sink = 0, tint?: THREE.Color) => {
      dummy.position.set(x, ground(x, z) - sink, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      this.pools.get(mesh)!.add(owner, dummy.matrix, tint);
    };

    // 1. Rim: crag needles on the high ground, boulders here and there. The
    // gentle slopes between them stay open meadow.
    for (let i = 0; i < 520; i++) {
      const rng = createRng(hashCoords(i, 7, 765));
      const x = (rng() - 0.5) * (ISLAND_HALF * 2 - 0.8);
      const z = (rng() - 0.5) * (ISLAND_HALF * 2 - 0.8);
      const edge = Math.max(Math.abs(x), Math.abs(z));
      if (edge < HALF_GRID + 0.6 || isNaturalWaterAt(x, z, preset)) continue;
      const h = ground(x, z);
      const slope = Math.abs(ground(x + 0.4, z) - h) + Math.abs(ground(x, z + 0.4) - h);
      const id = 'rim_' + i;
      if (!changed(id, preset + '/' + h.toFixed(2))) continue;
      if (h > 1.0 && (slope > 0.45 || rng() < 0.35)) {
        const s = 0.5 + rng() * 0.9;
        put(this.crags, id, x, z, rng() * 6.28, s * (0.8 + rng() * 0.4), s * (0.7 + rng() * 1.1), s, 0.2);
      } else if (slope < 0.6 && rng() < 0.75) {
        // Formerly rim forest. The draws stay so that no boulder moves.
        continue;
      } else if (rng() < 0.5) {
        const s = 0.6 + rng() * 1.2;
        put(this.rocks, id, x, z, rng() * 6.28, s * 1.4, s * 0.8, s, 0.03);
      }
    }

    // 2. Free tiles: low plants along the banks, a few boulders on the meadow
    const wet = (x: number, z: number) => isInsideGrid(x, z) && world.waterMask[cellIndex(x, z)] > 0;
    const level = (x: number, z: number) => isInsideGrid(x, z) ? (world.levelMask[cellIndex(x, z)] ?? 0) : 0;
    const bridges = new Set<number>();
    for (const b of world.buildings) {
      const def = getBuildingDefinition(b.type);
      if (!def || (b.type !== 'dream_bridge' && b.type !== 'wooden_pier' && def.placementRule !== 'water')) continue;
      const fp = getEffectiveFootprint(def, b.rotation);
      for (let dz = 0; dz < fp.d; dz++) {
        for (let dx = 0; dx < fp.w; dx++) bridges.add(cellIndex(b.gridX + dx, b.gridZ + dz));
      }
    }
    const nearBridge = (gx: number, gz: number) => {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (isInsideGrid(gx + dx, gz + dz) && bridges.has(cellIndex(gx + dx, gz + dz))) return true;
        }
      }
      return false;
    };

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const index = cellIndex(gx, gz);
        if (world.waterMask[index] || occupancyMap.has(index)) continue;
        const { x, z } = gridToWorldCenter(gx, gz);
        const id = 'ground_' + index;
        const banks = BANK_DIRECTIONS.filter(([dx, dz]) => wet(gx + dx, gz + dz));
        const rng = createRng(hashCoords(gx, gz, 3819));
        if (banks.length) {
          const style = shoreStyleAt(gx, gz, x, z);
          // Silver grass and reeds keep off bridge heads and terrace edges
          const clean = style !== 'silver' || nearBridge(gx, gz) ? [] : banks.filter(([dx, dz]) =>
            level(gx, gz) === 0 || level(gx + dx, gz + dz) === level(gx, gz));
          if (!changed(id, `${banks.join('/')}:${style}:${clean.join('/')}:${ground(x, z).toFixed(3)}`)) continue;
          if (style === 'grass') {
            const [dx, dz] = banks[0];
            const offset = (rng() - 0.5) * 0.44;
            color.setHex(LEAF_TINTS[rng() < 0.5 ? 0 : 2]);
            put(this.grass, id, x + dx * 0.30 + dz * offset, z + dz * 0.30 + dx * offset,
              rng() * 6.28, 1.22, 0.88 + rng() * 0.48, 1.22, 0.02, color);
          } else if (clean.length) {
            const shore = createRng(hashCoords(gx, gz, 5923));
            const [dx, dz] = clean[0];
            const tangent = (shore() - 0.5) * 0.44;
            const kind = shore();
            if (kind < 0.82) {
              const s = 0.90 + shore() * 0.30;
              color.setHex(SILVER_GRASS_TINTS[(index + Math.floor(shore() * 4)) & 3]);
              put(this.silverGrass, id, x + dx * 0.27 + dz * tangent, z + dz * 0.27 + dx * tangent,
                shore() * Math.PI * 2, s, s * (0.90 + shore() * 0.22), s, 0.02, color);
            }
            if (kind > 0.26) {
              // Beside the grass tuft where there is one, never inside it
              const along = kind < 0.82 ? tangent + (tangent >= 0 ? -0.32 : 0.32) : tangent;
              const s = 0.88 + shore() * 0.28;
              color.setHex(REED_PLUME_TINTS[(gx * 3 + gz) & 3]);
              put(this.reedPlumes, id, x + dx * 0.23 + dz * along, z + dz * 0.23 + dx * along,
                shore() * Math.PI * 2, s, s * (0.92 + shore() * 0.20), s, 0.02, color);
            }
          }
        } else if (rng() < 0.09 && rng() >= 0.7) {
          if (!changed(id, 'dry/' + ground(x, z).toFixed(3))) continue;
          for (let k = 0; k < 2; k++) {
            const size = (0.5 + rng() * 0.7) / (1 + k * 0.5);
            put(this.rocks, id, x + rng() * 0.4 - 0.2, z + rng() * 0.4 - 0.2, rng() * 6.28, size * 1.4, size * 0.7, size, 0.02);
          }
        }
      }
    }

    // 3. Boulders beside monuments
    for (const b of world.buildings) {
      const def = getBuildingDefinition(b.type);
      if (!def || def.placementRule === 'water' || b.type === 'pastel_house' || b.type === 'dream_path'
        || b.type === 'dream_grove' || b.type === 'park_fence' || b.type === 'park_entrance' || def.noGroundDecor) continue;
      const fp = getEffectiveFootprint(def, b.rotation);
      if (!changed(b.id, [b.type, b.gridX, b.gridZ, b.rotation, b.seed].join('/'))) continue;
      const center = gridToWorldCenter(b.gridX, b.gridZ, fp.w, fp.d);
      const rng = createRng(b.seed ^ 0x9e3779b9);
      if (rng() > 0.5) {
        const s = 0.3 + rng() * 0.3;
        put(this.rocks, b.id, center.x + fp.w * 0.46, center.z + fp.d * 0.4, rng() * 6.28, s * 1.3, s * 0.6, s, 0.02);
      }
    }

    for (const id of this.signatures.keys()) {
      if (!next.has(id)) {
        for (const pool of this.pools.values()) pool.remove(id);
      }
    }
    this.signatures = next;
  }

  public dispose(): void {
    const materials = new Set<THREE.Material>();
    for (const mesh of this.pools.keys()) {
      mesh.dispose();
      mesh.geometry.dispose();
      materials.add(mesh.material as THREE.Material);
    }
    for (const material of materials) material.dispose();
  }
}

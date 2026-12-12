import * as THREE from 'three';
import { withWaterLight } from './shaders/cloudShadow';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
import { LIGHT_CONIFERS, buildCypressGeometry, buildPineGeometry } from './builders/natureBuilder';
import { LEAF_TINTS, meadowPlant, meadowReeds } from './builders/meadowPlants';
import { DRY_LAND_HEIGHT, ISLAND_HALF } from './builders/terrainBuilder';
import { createRng, hashCoords, valueNoise2D } from '../utils/prng';

const BANK_DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const TILE_COUNT = GRID_SIZE * GRID_SIZE;
const WHITE = new THREE.Color(1, 1, 1);

// Stable pockets of growth shared by shore, meadow and rim. No dependence on
// the order of the buildings or on the number of unoccupied tiles.
function growthAt(x: number, z: number): number {
  return valueNoise2D(x * 0.39, z * 0.39, 1967);
}

function cleanGeoAttributes(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  }
  return g;
}

/** Conifer with a short trunk, merged into one geometry (base at y = 0). */
function buildTreePrototype(kind: 'pine' | 'cypress'): THREE.BufferGeometry {
  const trunk = cleanGeoAttributes(new THREE.CylinderGeometry(0.025, 0.035, 0.16, 5).translate(0, 0.08, 0));
  const crown = cleanGeoAttributes(kind === 'pine'
    ? buildPineGeometry(1.0, 0.24).translate(0, 0.04, 0)
    : buildCypressGeometry(1.1, 0.13, 7).translate(0, 0.1, 0));
  // Trunk vertices are darkened through a per-vertex colour.
  const tint = (g: THREE.BufferGeometry, c: number) => {
    const col = new THREE.Color(c);
    const arr = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < arr.length; i += 3) { arr[i] = col.r; arr[i + 1] = col.g; arr[i + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  return mergeGeometries([tint(trunk, 0x6a5450), tint(crown, 0xffffff)], false)!;
}

function buildGrassTuftPrototype(): THREE.BufferGeometry {
  const rng = createRng(918273);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const h = 0.18 + rng() * 0.22;
    const blade = new THREE.ConeGeometry(0.018, h, 3);
    blade.rotateX((rng() - 0.5) * 0.5).rotateZ((rng() - 0.5) * 0.5);
    blade.translate((rng() - 0.5) * 0.24, h * 0.5, (rng() - 0.5) * 0.24);
    parts.push(cleanGeoAttributes(blade));
  }
  return mergeGeometries(parts, false)!;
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
 * All small scenery as instanced meshes: rim crags, rim forest, shore grass,
 * scattered pines, boulders and round shrubs. Signatures avoid re-uploading
 * unchanged instances on every world edit.
 */
export class InstancedPropManager {
  private signatures = new Map<string, string>();
  private pools = new Map<THREE.InstancedMesh, PropSlots>();
  public readonly root = new THREE.Group();

  private pines: THREE.InstancedMesh;
  private cypresses: THREE.InstancedMesh;
  private grass: THREE.InstancedMesh;
  private crags: THREE.InstancedMesh;
  private rocks: THREE.InstancedMesh;
  private shrubs: THREE.InstancedMesh;

  private windUniforms = { uTime: { value: 0 }, uWindStrength: { value: 0.4 } };

  constructor(readonly softVegetation: boolean) {
    const treeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, flatShading: true });
    this.injectGentleInstancedWind(treeMat, 0.02, 0.5);
    // Instance colours are multiplied by the material colour (linear space): lighter conifers
    if (!softVegetation && LIGHT_CONIFERS) treeMat.color.setRGB(3, 2.3, 2.8);
    const grassMat = new THREE.MeshStandardMaterial({ vertexColors: softVegetation, roughness: 0.9, side: THREE.DoubleSide, flatShading: true });
    this.injectGentleInstancedWind(grassMat, 0.04, 0.05);
    const rockMat = withWaterLight(new THREE.MeshStandardMaterial({
      color: 0x908ba8, roughness: 0.96
    }));
    const shrubMat = new THREE.MeshStandardMaterial({ vertexColors: softVegetation, roughness: 0.9, flatShading: true });

    const tree = softVegetation ? meadowPlant : buildTreePrototype;
    this.pines = this.makeInstanced(tree('pine'), treeMat, TILE_COUNT);
    this.cypresses = this.makeInstanced(tree('cypress'), treeMat, TILE_COUNT);
    this.grass = this.makeInstanced(softVegetation ? meadowReeds() : buildGrassTuftPrototype(), grassMat, 4 * TILE_COUNT);
    this.crags = this.makeInstanced(buildBluffPrototype(), rockMat, 260);
    this.rocks = this.makeInstanced(new THREE.DodecahedronGeometry(0.17), rockMat, TILE_COUNT * 2);
    this.shrubs = this.makeInstanced(softVegetation ? meadowPlant('shrub') : new THREE.IcosahedronGeometry(0.16, 0), shrubMat, TILE_COUNT);
    this.root.add(this.crags, this.rocks, this.shrubs, this.pines, this.cypresses, this.grass);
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
      shader.uniforms.uTime = this.windUniforms.uTime;
      shader.uniforms.uWindStrength = this.windUniforms.uWindStrength;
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

  public update(elapsed: number, windStrength: number): void {
    this.windUniforms.uTime.value = elapsed;
    this.windUniforms.uWindStrength.value = windStrength;
  }

  public setVegetationVisibility(visible: boolean, shoreGrass: boolean): void {
    this.pines.visible = visible;
    this.cypresses.visible = visible;
    this.shrubs.visible = visible;
    this.grass.visible = visible && shoreGrass;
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
    const soft = this.softVegetation;
    const greens = soft ? LEAF_TINTS : [0x2a5a3e, 0x214a34, 0x356645, 0x2f4f3c];
    const shrubGreens = soft ? LEAF_TINTS : [0x3a6a42, 0x2e5a3a, 0x4a7a4a, 0x5a7d55];
    const reedGreens = soft ? LEAF_TINTS : [0x4d7a3e, 0x5a8a48, 0x3c6a3a, 0x6a8f5a];

    // 1. Rim: crag needles on the high ground, dark forest on the gentler slopes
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
        if (soft) {
          if (growthAt(x, z) < 0.46) continue;
          const angle = rng() * Math.PI * 2;
          const size = 0.82 + rng() * 0.48;
          put(this.pines, id, x, z, angle, size, size, size, 0.04, color.setHex(greens[i % 4]));
          // A shorter companion on the same gentle slope, never over the water or grid.
          const tx = x + Math.cos(angle) * 0.63, tz = z + Math.sin(angle) * 0.63;
          const rim = Math.max(Math.abs(tx), Math.abs(tz));
          if (rim > HALF_GRID + 0.35 && rim < ISLAND_HALF - 0.3 &&
              !isNaturalWaterAt(tx, tz, preset) && Math.abs(ground(tx, tz) - h) < 0.23) {
            put(this.cypresses, id, tx, tz, angle, 0.84, size * 0.72, 0.84, 0.03, color.setHex(greens[(i + 1) % 4]));
          }
          continue;
        }
        const s = 0.8 + rng() * 0.9;
        color.setHex(greens[Math.floor(rng() * 4)]);
        put(rng() < 0.55 ? this.pines : this.cypresses, id, x, z, rng() * 6.28, s, s * (0.9 + rng() * 0.4), s, 0.02, color);
      } else if (rng() < 0.5) {
        const s = 0.6 + rng() * 1.2;
        put(this.rocks, id, x, z, rng() * 6.28, s * 1.4, s * 0.8, s, 0.03);
      }
    }

    // 2. Free meadow tiles: shore grass along every bank, occasional pines, shrubs and boulders
    const wet = (x: number, z: number) => isInsideGrid(x, z) && world.waterMask[cellIndex(x, z)] > 0;
    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const index = cellIndex(gx, gz);
        if (world.waterMask[index] || occupancyMap.has(index)) continue;
        const { x, z } = gridToWorldCenter(gx, gz);
        const id = 'ground_' + index;
        const banks = BANK_DIRECTIONS.filter(([dx, dz]) => wet(gx + dx, gz + dz));
        const rng = createRng(hashCoords(gx, gz, 3819));
        if (banks.length) {
          if (!changed(id, banks.join('/') + ground(x, z).toFixed(2))) continue;
          if (soft && growthAt(x, z) < 0.49) continue;
          for (const [dx, dz] of banks) {
            const offset = (rng() - 0.5) * 0.48;
            const bx = x + dx * 0.32 + dz * offset;
            const bz = z + dz * 0.32 + dx * offset;
            color.setHex(reedGreens[rng() < 0.5 ? 0 : 2]);
            put(this.grass, id, bx, bz, rng() * 6.28, 1.3, 0.9 + rng() * 0.6, 1.3, 0.02, color);
          }
        } else if (rng() < 0.09) {
          if (!changed(id, 'dry/' + ground(x, z).toFixed(3))) continue;
          const kind = rng();
          if (soft && kind < 0.7) {
            if (growthAt(x, z) < 0.46) continue;
            const yaw = rng() * Math.PI * 2;
            put(this.shrubs, id, x + 0.18, z + 0.14, yaw, 1.05, 0.92, 1.05, 0.02, color.setHex(greens[index % 4]));
            if (kind > 0.28) {
              const s = 0.61 + rng() * 0.19;
              put(kind < 0.52 ? this.pines : this.cypresses, id, x - 0.12, z - 0.1, yaw, s, s, s, 0.02,
                color.setHex(greens[(index + 1) % 4]));
            }
            continue;
          }
          if (kind < 0.45) {
            color.setHex(shrubGreens[Math.floor(rng() * 4)]);
            put(this.shrubs, id, x + (rng() - 0.5) * 0.4, z + (rng() - 0.5) * 0.4, rng() * 6.28, 1.3, 0.85, 1.3, 0.02, color);
          } else if (kind < 0.7) {
            color.setHex(greens[Math.floor(rng() * 4)]);
            put(this.cypresses, id, x, z, rng() * 6.28, 0.7, 0.6 + rng() * 0.4, 0.7, 0.02, color);
          } else {
            for (let k = 0; k < 2; k++) {
              const size = (0.5 + rng() * 0.7) / (1 + k * 0.5);
              put(this.rocks, id, x + rng() * 0.4 - 0.2, z + rng() * 0.4 - 0.2, rng() * 6.28, size * 1.4, size * 0.7, size, 0.02);
            }
          }
        }
      }
    }

    // Release removed objects before allocating the replacements of a loaded world.
    const activeObjects = new Set([...world.autoFlora, ...world.buildings].map(item => item.id));
    for (const id of this.signatures.keys()) {
      if (!next.has(id) && !activeObjects.has(id)) {
        for (const pool of this.pools.values()) pool.remove(id);
      }
    }

    // 3. Automatic shore pines and grass belts
    for (const p of world.autoFlora) {
      const center = gridToWorldCenter(p.gridX, p.gridZ, 1, 1);
      const wx = center.x + p.offsetX;
      const wz = center.z + p.offsetZ;
      if (!changed(p.id, JSON.stringify(p) + ground(wx, wz).toFixed(3))) continue;
      if (soft && growthAt(wx, wz) < (p.kind === 'pine' ? 0.52 : 0.40)) continue;
      if (p.kind === 'pine') {
        color.setHex(greens[p.seed & 3]);
        const height = p.scale * (soft ? 0.87 : 1.1);
        put((p.seed & 4) ? this.pines : this.cypresses, p.id, wx, wz, ((p.seed & 0xff) / 255) * Math.PI * 2,
          p.scale, height, p.scale, 0.02, color);
      } else {
        for (let s = 0; s < 2; s++) {
          const sh = hashCoords(p.gridX * 7 + s, p.gridZ * 13 + s, p.seed);
          const sox = s === 0 ? 0 : (((sh & 0xff) / 255) - 0.5) * 0.34;
          const soz = s === 0 ? 0 : ((((sh >>> 8) & 0xff) / 255) - 0.5) * 0.34;
          color.setHex(reedGreens[(sh >>> 4) & 3]);
          put(this.grass, p.id, wx + sox, wz + soz, ((sh & 0xffff) / 0xffff) * Math.PI * 2,
            p.scale * (0.85 + s * 0.2), p.scale * (0.85 + s * 0.2), p.scale * (0.85 + s * 0.2), 0.03, color);
        }
      }
    }

    // 4. Topiary shrubs and boulders beside houses and monuments
    for (const b of world.buildings) {
      const def = getBuildingDefinition(b.type);
      if (!def || def.placementRule === 'water' || b.type === 'dream_path' || b.type === 'dream_grove'
        || b.type === 'park_fence' || b.type === 'park_entrance' || def.noGroundDecor) continue;
      const fp = getEffectiveFootprint(def, b.rotation);
      const eastFree = isInsideGrid(b.gridX + fp.w, b.gridZ) && !occupancyMap.has(cellIndex(b.gridX + fp.w, b.gridZ))
        && !world.waterMask[cellIndex(b.gridX + fp.w, b.gridZ)];
      if (!changed(b.id, [b.type, b.gridX, b.gridZ, b.rotation, b.seed, eastFree].join('/'))) continue;
      const center = gridToWorldCenter(b.gridX, b.gridZ, fp.w, fp.d);
      const rng = createRng(b.seed ^ 0x9e3779b9);
      if (b.type === 'pastel_house' && eastFree && rng() > 0.35) {
        color.setHex(shrubGreens[b.seed & 3]);
        put(this.shrubs, b.id, center.x + fp.w * 0.5 + 0.16, center.z + 0.25, 0, 0.9, 0.9, 0.9, 0.0, color);
      } else if (b.type !== 'pastel_house' && rng() > 0.5) {
        const s = 0.3 + rng() * 0.3;
        put(this.rocks, b.id, center.x + fp.w * 0.46, center.z + fp.d * 0.4, rng() * 6.28, s * 1.3, s * 0.6, s, 0.02);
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

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  GRID_SIZE,
  HALF_GRID,
  getNileCourse,
  getNileHalfWidth,
  WorldData,
  cellIndex,
  gridToWorldCenter,
  isInsideGrid
} from '../state/worldState';
import { getBuildingDefinition, getEffectiveFootprint } from './buildingRegistry';
import { buildDateCrown } from './builders/natureBuilder';
import { buildSandstoneLedge, createCliffMaterial, DRY_LAND_HEIGHT } from './builders/terrainBuilder';
import { applyWorldProportionalUVs, getPixelTexture } from './textures/pixelTextureFactory';
import { createRng, hashCoords } from '../utils/prng';

const BANK_DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const TILE_COUNT = GRID_SIZE * GRID_SIZE;

function cleanGeoAttributes(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') {
      g.deleteAttribute(k);
    }
  }
  return g;
}

function buildPalmPrototypes(): {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];


  const segments = 6;
  const totalHeight = 1.62;
  const leanAmount = 0.28;
  const segHeight = totalHeight / segments;

  let prevPos = new THREE.Vector3(0, 0, 0);
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const curve = t1 * t1;
    const nextPos = new THREE.Vector3(leanAmount * curve, t1 * totalHeight, 0);

    const rBottom = 0.105 - t0 * 0.042;
    const rTop = 0.1 - t1 * 0.045;
    const cyl = new THREE.CylinderGeometry(rTop, rBottom, segHeight * 1.08, 6);

    const mid = prevPos.clone().add(nextPos).multiplyScalar(0.5);
    const dir = nextPos.clone().sub(prevPos).normalize();
    quat.setFromUnitVectors(up, dir);
    mat4.compose(mid, quat, new THREE.Vector3(1, 1, 1));
    cyl.applyMatrix4(mat4);

    trunkParts.push(applyWorldProportionalUVs(cyl, 1.4));
    prevPos = nextPos;
  }

  return {
    trunkGeo: mergeGeometries(trunkParts, false)!,
    crownGeo: buildDateCrown(1, 0).translate(prevPos.x, prevPos.y, prevPos.z)
  };
}

function buildReedTuftPrototype(): THREE.BufferGeometry {
  const rng = createRng(918273);
  const parts: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const pos = new THREE.Vector3();

  const stalks = 6;
  for (let i = 0; i < stalks; i++) {
    const h = 0.28 + rng() * 0.24;
    const ox = (rng() - 0.5) * 0.26;
    const oz = (rng() - 0.5) * 0.26;
    const rx = (rng() - 0.5) * 0.24;
    const rz = (rng() - 0.5) * 0.24;

    const stalk = new THREE.CylinderGeometry(0.011, 0.02, h, 4);
    euler.set(rx, rng() * Math.PI, rz);
    quat.setFromEuler(euler);
    pos.set(ox, h * 0.5, oz);
    mat4.compose(pos, quat, scale);
    stalk.applyMatrix4(mat4);
    parts.push(cleanGeoAttributes(stalk));

    if (i % 2 === 0) {
      const head = i % 4 === 0
        ? new THREE.ConeGeometry(0.087, 0.072, 6).rotateX(Math.PI)
        : new THREE.CylinderGeometry(0.024, 0.025, 0.095, 5);
      pos.set(ox, h * 0.5, oz).add(new THREE.Vector3(0, h * 0.48, 0).applyQuaternion(quat));
      mat4.compose(pos, quat, scale);
      head.applyMatrix4(mat4);
      parts.push(cleanGeoAttributes(head));
    }
  }

  return mergeGeometries(parts, false)!;
}

function buildFenceSegmentPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Two vertical wooden posts + two horizontal rails (0.46 wide along X)
  for (const px of [-0.2, 0.2]) {
    const post = new THREE.BoxGeometry(0.042, 0.24, 0.042);
    post.translate(px, 0.12, 0);
    parts.push(applyWorldProportionalUVs(post, 1.5));
  }
  for (const ry of [0.09, 0.18]) {
    const rail = new THREE.BoxGeometry(0.46, 0.03, 0.026);
    rail.translate(0, ry, 0);
    parts.push(applyWorldProportionalUVs(rail, 1.5));
  }
  return mergeGeometries(parts, false)!;
}

function buildCratePrototype(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(0.18, 0.16, 0.18);
  box.translate(0, 0.08, 0);
  return applyWorldProportionalUVs(box, 1.6);
}

function buildAmphoraPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const belly = new THREE.SphereGeometry(0.062, 6, 5);
  belly.scale(1.0, 1.35, 1.0);
  belly.translate(0, 0.085, 0);
  parts.push(cleanGeoAttributes(belly));

  const neck = new THREE.CylinderGeometry(0.034, 0.026, 0.055, 6);
  neck.translate(0, 0.175, 0);
  parts.push(cleanGeoAttributes(neck));

  return mergeGeometries(parts, false)!;
}

function buildThornBush(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    for (const [radius, height, tilt] of [[0.08, 0.16, 0.66], [0.14, 0.25, 0.34]]) {
      const twig = new THREE.ConeGeometry(0.024, height, 4)
        .rotateZ(-tilt).translate(radius, height * 0.56, 0).rotateY(a);
      parts.push(cleanGeoAttributes(twig));
    }
  }
  return mergeGeometries(parts, false)!;
}

function buildHarvestGear(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-0.074, 0.074]) {
    parts.push(new THREE.BoxGeometry(0.024, 0.72, 0.024).translate(x, 0.36, 0));
  }
  for (let i = 1; i < 7; i++) {
    parts.push(new THREE.BoxGeometry(0.16, 0.018, 0.018).translate(0, i * 0.10, 0));
  }
  const ladder = mergeGeometries(parts, false)!.rotateX(-0.22).translate(0, 0, 0.14);
  const basket = new THREE.CylinderGeometry(0.092, 0.064, 0.12, 9, 1, true)
    .translate(0.16, 0.061, 0.06);
  const rim = new THREE.TorusGeometry(0.092, 0.012, 4, 9)
    .rotateX(Math.PI / 2).translate(0.16, 0.12, 0.06);
  return mergeGeometries([ladder, basket, rim].map(g => applyWorldProportionalUVs(g, 1.4)), false)!;
}

// Keep active instances packed. Removing one only relocates the last instance.
class PropSlots {
  private owners: string[] = [];
  private slots = new Map<string, Set<number>>();
  private matrix = new THREE.Matrix4();
  private color = new THREE.Color();

  constructor(readonly mesh: THREE.InstancedMesh) {}

  add(owner: string, matrix: THREE.Matrix4, color?: THREE.Color): void {
    const index = this.mesh.count++;
    this.owners.push(owner);
    const indices = this.slots.get(owner) ?? new Set<number>();
    indices.add(index);
    this.slots.set(owner, indices);
    this.mesh.setMatrixAt(index, matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (color) {
      this.mesh.setColorAt(index, color);
      this.mesh.instanceColor!.needsUpdate = true;
    }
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

export class InstancedPropManager {
  private signatures = new Map<string, string>();
  private pools = new Map<THREE.InstancedMesh, PropSlots>();
  public readonly root = new THREE.Group();

  private palmTrunkMesh: THREE.InstancedMesh;
  private palmCrownMesh: THREE.InstancedMesh;
  private reedMesh: THREE.InstancedMesh;
  private fenceMesh: THREE.InstancedMesh;
  private crateMesh: THREE.InstancedMesh;
  private amphoraMesh: THREE.InstancedMesh;

  private rocks: THREE.InstancedMesh;
  private ruins: THREE.InstancedMesh;
  private shrubs: THREE.InstancedMesh;
  private ledges: THREE.InstancedMesh;
  private harvestGear: THREE.InstancedMesh;

  private windUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.45 }
  };

  constructor() {
    const texWood = getPixelTexture('woodPlanks');

    const { trunkGeo, crownGeo } = buildPalmPrototypes();
    const reedGeo = buildReedTuftPrototype();
    const fenceGeo = buildFenceSegmentPrototype();
    const crateGeo = buildCratePrototype();
    const amphoraGeo = buildAmphoraPrototype();

    const trunkMat = new THREE.MeshStandardMaterial({
      map: texWood,
      color: 0xa67c56,
      roughness: 0.9,
      flatShading: true
    });

    const crownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.82,
      side: THREE.DoubleSide,
      flatShading: true
    });
    this.injectGentleInstancedWind(crownMat, 0.032, 0.9);

    const reedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      side: THREE.DoubleSide,
      flatShading: true
    });
    this.injectGentleInstancedWind(reedMat, 0.045, 0.15);

    const fenceMat = new THREE.MeshStandardMaterial({
      map: texWood,
      color: 0xc8a076,
      roughness: 0.9,
      flatShading: true
    });

    const crateMat = new THREE.MeshStandardMaterial({
      map: texWood,
      color: 0xd9b388,
      roughness: 0.88,
      flatShading: true
    });

    const amphoraMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      flatShading: true
    });

    this.palmTrunkMesh = this.makeInstanced(trunkGeo, trunkMat, TILE_COUNT);
    this.palmCrownMesh = this.makeInstanced(crownGeo, crownMat, TILE_COUNT);
    this.reedMesh = this.makeInstanced(reedGeo, reedMat, 4 * TILE_COUNT);
    this.fenceMesh = this.makeInstanced(fenceGeo, fenceMat, 2 * TILE_COUNT);
    this.crateMesh = this.makeInstanced(crateGeo, crateMat, TILE_COUNT);
    this.amphoraMesh = this.makeInstanced(amphoraGeo, amphoraMat, 2 * TILE_COUNT);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xc49b70, roughness: 0.98, flatShading: true });
    this.ledges = this.makeInstanced(buildSandstoneLedge(), createCliffMaterial(), 64);
    this.rocks = this.makeInstanced(new THREE.DodecahedronGeometry(0.17), stoneMat, TILE_COUNT * 4);
    this.ruins = this.makeInstanced(new THREE.BoxGeometry(0.46, 0.23, 0.26), stoneMat, TILE_COUNT);
    this.shrubs = this.makeInstanced(buildThornBush(), fenceMat, TILE_COUNT);
    this.harvestGear = this.makeInstanced(buildHarvestGear(), crateMat, TILE_COUNT);
    this.root.add(
      this.ledges, this.rocks, this.ruins, this.shrubs, this.harvestGear,
      this.palmTrunkMesh,
      this.palmCrownMesh,
      this.reedMesh,
      this.fenceMesh,
      this.crateMesh,
      this.amphoraMesh
    );
  }

  private makeInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    capacity: number
  ): THREE.InstancedMesh {
    const im = new THREE.InstancedMesh(geo, mat, capacity);
    im.count = 0;
    this.pools.set(im, new PropSlots(im));
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    return im;
  }

  private injectGentleInstancedWind(
    mat: THREE.MeshStandardMaterial,
    amp: number,
    heightStart: number
  ): void {
    mat.customProgramCacheKey = () => `prop-wind-${amp}-${heightStart}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.windUniforms.uTime;
      shader.uniforms.uWindStrength = this.windUniforms.uWindStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform float uWindStrength;`
        )
        .replace(
          '#include <project_vertex>',
          /* glsl */ `
          vec4 mvPosition = vec4( transformed, 1.0 );
          #ifdef USE_INSTANCING
            mvPosition = instanceMatrix * mvPosition;
            float phase = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 1.3;
            float hFactor = clamp((transformed.y - ${heightStart.toFixed(2)}) * 1.2, 0.0, 1.4);
            float gust = sin(uTime * (1.5 + uWindStrength * 1.8) + phase) * (${amp.toFixed(4)} * (0.4 + uWindStrength));
            mvPosition.x += gust * hFactor;
            mvPosition.z += cos(uTime * 1.3 + phase) * gust * 0.6 * hFactor;
          #endif
          mvPosition = modelViewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;
          `
        );
    };
  }

  public update(elapsed: number, windStrength: number): void {
    this.windUniforms.uTime.value = elapsed;
    this.windUniforms.uWindStrength.value = windStrength;
  }

  public rebuild(
    world: WorldData,
    occupancyMap: Map<number, unknown>,
    ground: (x: number, z: number) => number = () => DRY_LAND_HEIGHT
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
      yaw: number, sx: number, sy: number, sz: number, sink = 0) => {
      dummy.position.set(x, ground(x, z) - sink, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      this.pools.get(mesh)!.add(owner, dummy.matrix);
    };

    const river = getNileCourse(world.waterMask);
    for (let i = 0; i < 50; i++) {
      const rng = createRng(hashCoords(i, 0, 765));
      const x = -31 + i * 1.24 + rng() * 0.52;
      const z = -HALF_GRID - 1.85 - 0.92 * Math.sin(x * 0.23) - rng() * 0.95;
      if (Math.abs(x - river(z)) < getNileHalfWidth(z) + 2.8) continue;
      const id = 'ledge_' + i;
      if (!changed(id, ground(x, z).toFixed(3))) continue;
      put(this.ledges, id, x, z, (rng() - 0.5) * 0.95,
        1.0 + rng() * 0.84, 0.68 + rng() * 0.6, 0.91 + rng() * 0.56, 0.18);
    }

    // The mask controls each free bank tile, including new canals and loaded v1 maps.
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
          for (const [dx, dz] of banks) {
            const offset = (rng() - 0.5) * 0.48;
            const bx = x + dx * 0.32 + dz * offset;
            const bz = z + dz * 0.32 + dx * offset;
            dummy.position.set(bx, ground(bx, bz) - 0.025, bz);
            dummy.rotation.set(0, rng() * 6.28, 0);
            dummy.scale.set(1.3, 0.92 + rng() * 0.57, 1.3);
            dummy.updateMatrix();
            color.setHex(rng() < 0.5 ? 0x79824a : 0x596a37);
            this.pools.get(this.reedMesh)!.add(id, dummy.matrix, color);
          }
        } else if (rng() < 0.105 && ground(x, z) > DRY_LAND_HEIGHT + 0.006) {
          if (!changed(id, 'dry/' + ground(x, z).toFixed(3))) continue;
          const kind = rng();
          if (kind < 0.28) put(this.shrubs, id, x, z, rng() * 6.28, 1.2, 1, 1.2);
          else if (kind < 0.40) put(this.ruins, id, x, z, rng() * 3, 1, 1, 1, 0.025);
          else {
            for (let k = 0; k < 3; k++) {
              const size = (0.46 + rng() * 0.8) / (1 + k * 0.44);
              put(this.rocks, id, x + rng() * 0.4 - 0.2, z + rng() * 0.4 - 0.2,
                rng() * 6.28, size * 1.4, size * 0.75, size);
            }
          }
        }
      }
    }

    // Release removed objects before allocating the replacements of a loaded world.
    const activeObjects = new Set([...world.autoPalms, ...world.buildings].map(item => item.id));
    for (const id of this.signatures.keys()) {
      if (!next.has(id) && !activeObjects.has(id)) {
        for (const pool of this.pools.values()) pool.remove(id);
      }
    }

    // 1. Automatic Shore Date Palms & Dense Shoreline Reed Belts
    const crownPalette = [0xf4eccb, 0xffffe3, 0xe9e9c4, 0xf3ffd2];
    const reedPalette = [0x567835, 0x67883f, 0x4b6b2f, 0x7a9248];

    for (const p of world.autoPalms) {
      const center = gridToWorldCenter(p.gridX, p.gridZ, 1, 1);
      const wx = center.x + p.offsetX;
      const wz = center.z + p.offsetZ;

      if (!changed(p.id, JSON.stringify(p) + ground(wx, wz).toFixed(3))) continue;
      if (p.kind === 'palm') {
        const yaw = ((p.seed & 0xff) / 255) * Math.PI * 2;
        dummy.position.set(wx, ground(wx, wz) - 0.02, wz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();

        this.pools.get(this.palmTrunkMesh)!.add(p.id, dummy.matrix);
        color.setHex(crownPalette[p.seed & 3]);
        this.pools.get(this.palmCrownMesh)!.add(p.id, dummy.matrix, color);
        if ((p.seed & 3) === 0) put(this.harvestGear, p.id, wx, wz, yaw, p.scale, p.scale, p.scale);
      } else if (p.kind === 'reed') {
        // Place 2 clustered reed sub-tufts right near the bank edge for a rich coastal reed belt
        const subCount = 2;
        for (let s = 0; s < subCount; s++) {
          const sh = hashCoords(p.gridX * 7 + s, p.gridZ * 13 + s, p.seed);
          const sox = s === 0 ? 0 : (((sh & 0xff) / 255) - 0.5) * 0.34;
          const soz = s === 0 ? 0 : ((((sh >>> 8) & 0xff) / 255) - 0.5) * 0.34;
          dummy.position.set(wx + sox, ground(wx + sox, wz + soz) - 0.035, wz + soz);
          dummy.rotation.set(0, ((sh & 0xffff) / 0xffff) * Math.PI * 2, 0);
          dummy.scale.setScalar(p.scale * (0.85 + (s * 0.2)));
          dummy.updateMatrix();

          color.setHex(reedPalette[(sh >>> 4) & 3]);
          this.pools.get(this.reedMesh)!.add(p.id, dummy.matrix, color);
        }
      }
    }

    // 2. Micro-Decorations around Buildings (Wooden Fences, Clay Amphorae & Cargo Crates)
    const amphoraShades = [0xbf6640, 0xcf7a4e, 0xa85535, 0xd48c5c];

    for (const b of world.buildings) {
      const def = getBuildingDefinition(b.type);
      if (!def) continue;
      const isDryTileFree = (gx: number, gz: number): boolean => {
        if (!isInsideGrid(gx, gz)) return false;
        const idx = cellIndex(gx, gz);
        return world.waterMask[idx] === 0 && !occupancyMap.has(idx);
      };

      const eastFree = isDryTileFree(b.gridX + 1, b.gridZ);
      const southFree = isDryTileFree(b.gridX, b.gridZ + 1);
      const signature = [b.type, b.gridX, b.gridZ, b.rotation, b.seed, eastFree, southFree].join('/');
      if (!changed(b.id, signature)) continue;
      const fp = getEffectiveFootprint(def, b.rotation);
      const center = gridToWorldCenter(b.gridX, b.gridZ, fp.w, fp.d);
      const rng = createRng(b.seed ^ 0x9e3779b9);

      if (def.placementRule !== 'water' && b.type !== 'sandstone_path') {
        for (let k = 0; k < 3; k++) {
          const x = center.x + fp.w * (0.30 + k * 0.05);
          const z = center.z + fp.d * (0.44 - rng() * 0.12);
          const scale = 0.18 + rng() * 0.29;
          put(this.rocks, b.id, x, z, rng() * 6.28, scale * 1.35, scale * 0.64, scale);
        }
      }
      // Rustic yard fences + crates + amphorae beside Mud Houses & Oasis Farms
      if (b.type === 'mud_house' || b.type === 'oasis_farm') {
        const halfW = fp.w * 0.5;
        const halfD = fp.d * 0.5;

        // Check orthogonal neighbor tiles for open courtyard fence edges
        if (b.type === 'mud_house' && eastFree && rng() > 0.35) {
          dummy.position.set(center.x + halfW - 0.02, DRY_LAND_HEIGHT, center.z + 0.18);
          dummy.rotation.set(0, Math.PI * 0.5, 0);
          dummy.scale.setScalar(0.92);
          dummy.updateMatrix();
          this.pools.get(this.fenceMesh)!.add(b.id, dummy.matrix);
        }
        if (b.type === 'mud_house' && southFree && rng() > 0.35) {
          dummy.position.set(center.x + 0.18, DRY_LAND_HEIGHT, center.z + halfD - 0.02);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0.92);
          dummy.updateMatrix();
          this.pools.get(this.fenceMesh)!.add(b.id, dummy.matrix);
        }

        // Clay amphorae & wooden crate tucked against house walls
        dummy.position.set(
          center.x + (rng() > 0.5 ? 0.36 : -0.36),
          DRY_LAND_HEIGHT,
          center.z + 0.34
        );
        dummy.rotation.set(0, rng() * Math.PI, (rng() - 0.5) * 0.1);
        dummy.scale.setScalar(0.85 + rng() * 0.25);
        dummy.updateMatrix();
        color.setHex(amphoraShades[b.seed & 3]);
        this.pools.get(this.amphoraMesh)!.add(b.id, dummy.matrix, color);

        if (b.type === 'mud_house' && rng() > 0.35) {
          dummy.position.set(center.x - 0.34, DRY_LAND_HEIGHT, center.z - 0.34);
          dummy.rotation.set(0, (rng() - 0.5) * 0.4, 0);
          dummy.scale.setScalar(0.88 + rng() * 0.2);
          dummy.updateMatrix();
          this.pools.get(this.crateMesh)!.add(b.id, dummy.matrix);
        }
      }

      // Marketplace, Nile Dock, Column Temple & Sphinx micro-props (amphora clusters & cargo crates)
      if (
        def.id === 'marketplace' ||
        b.type === 'nile_dock' ||
        def.id === 'column_temple' ||
        b.type === 'sphinx'
      ) {
        const halfW = fp.w * 0.5;
        const halfD = fp.d * 0.5;

        for (let k = 0; k < 2; k++) {
          const ax = center.x + (k === 0 ? halfW - 0.12 : -halfW + 0.14);
          const az = center.z + halfD - 0.12 - k * 0.14;
          dummy.position.set(ax, DRY_LAND_HEIGHT + 0.04, az);
          dummy.rotation.set(0, rng() * Math.PI * 2, 0);
          dummy.scale.setScalar(0.9 + rng() * 0.22);
          dummy.updateMatrix();
          color.setHex(amphoraShades[(b.seed + k) & 3]);
          this.pools.get(this.amphoraMesh)!.add(b.id, dummy.matrix, color);
        }

        if (b.type !== 'sphinx') {
          dummy.position.set(center.x + halfW - 0.18, DRY_LAND_HEIGHT + 0.05, center.z - halfD + 0.2);
          dummy.rotation.set(0, rng() * 0.5, 0);
          dummy.scale.setScalar(0.95);
          dummy.updateMatrix();
          this.pools.get(this.crateMesh)!.add(b.id, dummy.matrix);
        }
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

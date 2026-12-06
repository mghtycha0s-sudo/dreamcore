import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  GRID_SIZE,
  WorldData,
  cellIndex,
  gridToWorldCenter,
  isInsideGrid
} from '../state/worldState';
import { getBuildingDefinition, getEffectiveFootprint } from './buildingRegistry';
import { DRY_LAND_HEIGHT } from './builders/terrainBuilder';
import { applyWorldProportionalUVs, getPixelTexture } from './textures/pixelTextureFactory';
import { createRng, hashCoords } from '../utils/prng';

const MAX_PALMS = 450;
const MAX_REEDS = 1200;
const MAX_FENCES = 650;
const MAX_CRATES = 500;
const MAX_AMPHORAE = 700;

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
  const crownParts: THREE.BufferGeometry[] = [];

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

  // Date clusters + 8 arched fronds centered at prevPos
  const crownOrigin = prevPos.clone();
  for (let c = 0; c < 3; c++) {
    const ca = (c / 3) * Math.PI * 2 + 0.4;
    const cl = new THREE.DodecahedronGeometry(0.068, 0);
    cl.translate(
      crownOrigin.x + Math.cos(ca) * 0.085,
      crownOrigin.y - 0.05,
      crownOrigin.z + Math.sin(ca) * 0.085
    );
    crownParts.push(cleanGeoAttributes(cl));
  }

  const frondCount = 8;
  for (let f = 0; f < frondCount; f++) {
    const angle = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.14;
    const frondLen = f % 2 === 0 ? 0.72 : 0.62;
    const parts = 3;
    let fx = 0;
    let fy = 0.02;
    let pitch = 0.36 - (f % 2) * 0.08;

    for (let p = 0; p < parts; p++) {
      const segL = frondLen / parts;
      const wStart = (1 - p / parts) * 0.17 + 0.03;
      const wEnd = (1 - (p + 1) / parts) * 0.15 + 0.01;

      const blade = new THREE.BufferGeometry();
      const verts = new Float32Array([
        0, 0, -wStart * 0.5,
        0, 0, wStart * 0.5,
        segL, 0, wEnd * 0.5,
        0, 0, -wStart * 0.5,
        segL, 0, wEnd * 0.5,
        segL, 0, -wEnd * 0.5
      ]);
      blade.setAttribute('position', new THREE.BufferAttribute(verts, 3));

      const rotZ = new THREE.Matrix4().makeRotationZ(pitch);
      const transLocal = new THREE.Matrix4().makeTranslation(fx, fy, 0);
      const rotY = new THREE.Matrix4().makeRotationY(angle);
      const transTop = new THREE.Matrix4().makeTranslation(
        crownOrigin.x,
        crownOrigin.y,
        crownOrigin.z
      );

      blade.applyMatrix4(rotZ);
      blade.applyMatrix4(transLocal);
      blade.applyMatrix4(rotY);
      blade.applyMatrix4(transTop);
      crownParts.push(cleanGeoAttributes(blade));

      fx += Math.cos(pitch) * segL * 0.96;
      fy += Math.sin(pitch) * segL * 0.96;
      pitch -= 0.42;
    }
  }

  return {
    trunkGeo: mergeGeometries(trunkParts, false)!,
    crownGeo: mergeGeometries(crownParts, false)!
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
      const head = new THREE.CylinderGeometry(0.022, 0.022, 0.085, 5);
      pos.set(ox * 1.06, h * 0.86, oz * 1.06);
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

export class InstancedPropManager {
  public readonly root = new THREE.Group();

  private palmTrunkMesh: THREE.InstancedMesh;
  private palmCrownMesh: THREE.InstancedMesh;
  private reedMesh: THREE.InstancedMesh;
  private fenceMesh: THREE.InstancedMesh;
  private crateMesh: THREE.InstancedMesh;
  private amphoraMesh: THREE.InstancedMesh;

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

    this.palmTrunkMesh = this.makeInstanced(trunkGeo, trunkMat, MAX_PALMS);
    this.palmCrownMesh = this.makeInstanced(crownGeo, crownMat, MAX_PALMS);
    this.reedMesh = this.makeInstanced(reedGeo, reedMat, MAX_REEDS);
    this.fenceMesh = this.makeInstanced(fenceGeo, fenceMat, MAX_FENCES);
    this.crateMesh = this.makeInstanced(crateGeo, crateMat, MAX_CRATES);
    this.amphoraMesh = this.makeInstanced(amphoraGeo, amphoraMat, MAX_AMPHORAE);

    this.root.add(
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
    occupancyMap: Map<number, unknown>
  ): void {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    let palmIdx = 0;
    let reedIdx = 0;
    let fenceIdx = 0;
    let crateIdx = 0;
    let amphoraIdx = 0;

    // 1. Automatic Shore Date Palms & Dense Shoreline Reed Belts
    const crownPalette = [0x517733, 0x5f853b, 0x45692b, 0x6b8f42];
    const reedPalette = [0x567835, 0x67883f, 0x4b6b2f, 0x7a9248];

    for (const p of world.autoPalms) {
      const center = gridToWorldCenter(p.gridX, p.gridZ, 1, 1);
      const wx = center.x + p.offsetX;
      const wz = center.z + p.offsetZ;

      if (p.kind === 'palm' && palmIdx < MAX_PALMS) {
        const yaw = ((p.seed & 0xff) / 255) * Math.PI * 2;
        dummy.position.set(wx, DRY_LAND_HEIGHT - 0.02, wz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();

        this.palmTrunkMesh.setMatrixAt(palmIdx, dummy.matrix);
        this.palmCrownMesh.setMatrixAt(palmIdx, dummy.matrix);
        color.setHex(crownPalette[p.seed & 3]);
        this.palmCrownMesh.setColorAt(palmIdx, color);
        palmIdx++;
      } else if (p.kind === 'reed') {
        // Place 2 clustered reed sub-tufts right near the bank edge for a rich coastal reed belt
        const subCount = 2;
        for (let s = 0; s < subCount && reedIdx < MAX_REEDS; s++) {
          const sh = hashCoords(p.gridX * 7 + s, p.gridZ * 13 + s, p.seed);
          const sox = s === 0 ? 0 : (((sh & 0xff) / 255) - 0.5) * 0.34;
          const soz = s === 0 ? 0 : ((((sh >>> 8) & 0xff) / 255) - 0.5) * 0.34;
          dummy.position.set(wx + sox, DRY_LAND_HEIGHT - 0.1, wz + soz);
          dummy.rotation.set(0, ((sh & 0xffff) / 0xffff) * Math.PI * 2, 0);
          dummy.scale.setScalar(p.scale * (0.85 + (s * 0.2)));
          dummy.updateMatrix();

          this.reedMesh.setMatrixAt(reedIdx, dummy.matrix);
          color.setHex(reedPalette[(sh >>> 4) & 3]);
          this.reedMesh.setColorAt(reedIdx, color);
          reedIdx++;
        }
      }
    }

    // 2. Micro-Decorations around Buildings (Wooden Fences, Clay Amphorae & Cargo Crates)
    const amphoraShades = [0xbf6640, 0xcf7a4e, 0xa85535, 0xd48c5c];

    for (const b of world.buildings) {
      const def = getBuildingDefinition(b.type);
      if (!def) continue;
      const fp = getEffectiveFootprint(def, b.rotation);
      const center = gridToWorldCenter(b.gridX, b.gridZ, fp.w, fp.d);
      const rng = createRng(b.seed ^ 0x9e3779b9);

      const isDryTileFree = (gx: number, gz: number): boolean => {
        if (!isInsideGrid(gx, gz)) return false;
        const idx = cellIndex(gx, gz);
        return world.waterMask[idx] === 0 && !occupancyMap.has(idx);
      };

      // Rustic yard fences + crates + amphorae beside Mud Houses & Oasis Farms
      if (b.type === 'mud_house' || b.type === 'oasis_farm') {
        const halfW = fp.w * 0.5;
        const halfD = fp.d * 0.5;

        // Check orthogonal neighbor tiles for open courtyard fence edges
        if (isDryTileFree(b.gridX + 1, b.gridZ) && rng() > 0.35 && fenceIdx < MAX_FENCES) {
          dummy.position.set(center.x + halfW - 0.02, DRY_LAND_HEIGHT, center.z + 0.18);
          dummy.rotation.set(0, Math.PI * 0.5, 0);
          dummy.scale.setScalar(0.92);
          dummy.updateMatrix();
          this.fenceMesh.setMatrixAt(fenceIdx++, dummy.matrix);
        }
        if (isDryTileFree(b.gridX, b.gridZ + 1) && rng() > 0.35 && fenceIdx < MAX_FENCES) {
          dummy.position.set(center.x + 0.18, DRY_LAND_HEIGHT, center.z + halfD - 0.02);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0.92);
          dummy.updateMatrix();
          this.fenceMesh.setMatrixAt(fenceIdx++, dummy.matrix);
        }

        // Clay amphorae & wooden crate tucked against house walls
        if (amphoraIdx < MAX_AMPHORAE) {
          dummy.position.set(
            center.x + (rng() > 0.5 ? 0.36 : -0.36),
            DRY_LAND_HEIGHT,
            center.z + 0.34
          );
          dummy.rotation.set(0, rng() * Math.PI, (rng() - 0.5) * 0.1);
          dummy.scale.setScalar(0.85 + rng() * 0.25);
          dummy.updateMatrix();
          this.amphoraMesh.setMatrixAt(amphoraIdx, dummy.matrix);
          color.setHex(amphoraShades[amphoraIdx & 3]);
          this.amphoraMesh.setColorAt(amphoraIdx, color);
          amphoraIdx++;
        }

        if (b.type === 'mud_house' && rng() > 0.35 && crateIdx < MAX_CRATES) {
          dummy.position.set(center.x - 0.34, DRY_LAND_HEIGHT, center.z - 0.34);
          dummy.rotation.set(0, (rng() - 0.5) * 0.4, 0);
          dummy.scale.setScalar(0.88 + rng() * 0.2);
          dummy.updateMatrix();
          this.crateMesh.setMatrixAt(crateIdx++, dummy.matrix);
        }
      }

      // Marketplace, Nile Dock, Column Temple & Sphinx micro-props (amphora clusters & cargo crates)
      if (
        b.type === 'marketplace' ||
        b.type === 'nile_dock' ||
        b.type === 'column_temple' ||
        b.type === 'sphinx'
      ) {
        const halfW = fp.w * 0.5;
        const halfD = fp.d * 0.5;

        for (let k = 0; k < 2 && amphoraIdx < MAX_AMPHORAE; k++) {
          const ax = center.x + (k === 0 ? halfW - 0.12 : -halfW + 0.14);
          const az = center.z + halfD - 0.12 - k * 0.14;
          dummy.position.set(ax, DRY_LAND_HEIGHT + 0.04, az);
          dummy.rotation.set(0, rng() * Math.PI * 2, 0);
          dummy.scale.setScalar(0.9 + rng() * 0.22);
          dummy.updateMatrix();
          this.amphoraMesh.setMatrixAt(amphoraIdx, dummy.matrix);
          color.setHex(amphoraShades[(amphoraIdx + k) & 3]);
          this.amphoraMesh.setColorAt(amphoraIdx, color);
          amphoraIdx++;
        }

        if (b.type !== 'sphinx' && crateIdx < MAX_CRATES) {
          dummy.position.set(center.x + halfW - 0.18, DRY_LAND_HEIGHT + 0.05, center.z - halfD + 0.2);
          dummy.rotation.set(0, rng() * 0.5, 0);
          dummy.scale.setScalar(0.95);
          dummy.updateMatrix();
          this.crateMesh.setMatrixAt(crateIdx++, dummy.matrix);
        }
      }
    }

    const finalize = (im: THREE.InstancedMesh, count: number) => {
      im.count = count;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) {
        im.instanceColor.needsUpdate = true;
      }
    };

    finalize(this.palmTrunkMesh, palmIdx);
    finalize(this.palmCrownMesh, palmIdx);
    finalize(this.reedMesh, reedIdx);
    finalize(this.fenceMesh, fenceIdx);
    finalize(this.crateMesh, crateIdx);
    finalize(this.amphoraMesh, amphoraIdx);
  }

  public dispose(): void {
    const list = [
      this.palmTrunkMesh,
      this.palmCrownMesh,
      this.reedMesh,
      this.fenceMesh,
      this.crateMesh,
      this.amphoraMesh
    ];
    for (const im of list) {
      im.geometry.dispose();
      (im.material as THREE.Material).dispose();
    }
  }
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng } from '../../utils/prng';
import { applyWorldProportionalUVs, getPixelTexture } from '../textures/pixelTextureFactory';

let natureMatsReady = false;
let trunkMat!: THREE.MeshStandardMaterial;
let frondMatOlive!: THREE.MeshStandardMaterial;
let moundMat!: THREE.MeshStandardMaterial;

function ensureNatureMats(): void {
  if (natureMatsReady) return;
  const texWood = getPixelTexture('woodPlanks');
  trunkMat = new THREE.MeshStandardMaterial({
    map: texWood,
    color: 0xa67c56,
    roughness: 0.9,
    flatShading: true
  });
  frondMatOlive = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.8,
    side: THREE.DoubleSide,
    flatShading: true
  });
  moundMat = new THREE.MeshStandardMaterial({
    color: 0x567737,
    roughness: 0.92,
    flatShading: true
  });
  natureMatsReady = true;
}

function stripExtraAttrs(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)
    );
  }
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') {
      g.deleteAttribute(k);
    }
  }
  return g;
}

// A folded midrib with paired, notched leaflets. Both palm renderers use the same crown.
export function buildDateCrown(size: number, phase: number): THREE.BufferGeometry {
  const vertices: number[] = [];
  const colors: number[] = [];
  const light = new THREE.Color(0x899347);
  const dark = new THREE.Color(0x556632);
  for (let f = 0; f < 12; f++) {
    const upper = f % 2 === 0;
    const angle = f * Math.PI / 6 + phase;
    const length = size * (upper ? 0.67 : 0.86);
    const point = (t: number, width: number, fold: number) => {
      const along = t * length;
      const height = size * (Math.sin(t * Math.PI) * (upper ? 0.29 : 0.20)
        + t * (upper ? 0.10 : -0.29) - fold);
      return [along * Math.cos(angle) - width * Math.sin(angle), height,
        along * Math.sin(angle) + width * Math.cos(angle)];
    };
    for (const side of [-1, 1]) {
      const shade = upper && side > 0 ? light : dark.clone().lerp(light, upper ? 0.55 : 0.16);
      for (let k = 0; k < 5; k++) {
        const t = k / 5;
        const end = (k + 1) / 5;
        const w = size * (0.035 + Math.sin((t + 0.10) * Math.PI) * 0.125);
        const a = point(t, 0, 0);
        const b = point(end, 0, 0);
        const tip = point(Math.min(1, end + 0.09), side * w, w * 0.32);
        const heel = point(t + 0.035, side * w * 0.68, w * 0.20);
        for (const v of side > 0 ? [a, heel, tip, a, tip, b] : [a, tip, heel, a, b, tip]) {
          vertices.push(...v);
          colors.push(shade.r, shade.g, shade.b);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function buildPalmGroveMesh(seed: number, _level = 1): THREE.Group {
  ensureNatureMats();
  const rng = createRng(seed);
  const group = new THREE.Group();

  const mound = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.06, 8), moundMat);
  mound.position.y = 0.03;
  mound.receiveShadow = true;
  group.add(mound);

  const trunkGeos: THREE.BufferGeometry[] = [];
  const crownGeos: THREE.BufferGeometry[] = [];

  const offsets = [
    [-0.18, -0.14, 1.05],
    [0.19, 0.12, 0.84],
    [-0.04, 0.22, 0.68]
  ];

  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  for (let tIdx = 0; tIdx < 3; tIdx++) {
    const [ox, oz, hScale] = offsets[tIdx];
    const totalH = (1.42 + rng() * 0.45) * hScale;
    const leanAngle = rng() * Math.PI * 2;
    const leanAmt = (0.22 + rng() * 0.22) * hScale;
    const segs = 5;
    const segH = totalH / segs;

    let prev = new THREE.Vector3(ox, 0.03, oz);
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const curve = t1 * t1;
      const next = new THREE.Vector3(
        ox + Math.cos(leanAngle) * leanAmt * curve,
        0.03 + t1 * totalH,
        oz + Math.sin(leanAngle) * leanAmt * curve
      );

      const rBot = (0.105 - t0 * 0.04) * Math.max(0.75, hScale);
      const rTop = (0.098 - t1 * 0.045) * Math.max(0.75, hScale);
      const cyl = new THREE.CylinderGeometry(rTop, rBot, segH * 1.08, 6);

      const mid = prev.clone().add(next).multiplyScalar(0.5);
      const dir = next.clone().sub(prev).normalize();
      quat.setFromUnitVectors(up, dir);
      mat4.compose(mid, quat, new THREE.Vector3(1, 1, 1));
      cyl.applyMatrix4(mat4);

      trunkGeos.push(stripExtraAttrs(applyWorldProportionalUVs(cyl, 1.4)));
      prev = next;
    }

    crownGeos.push(buildDateCrown(hScale, rng() * Math.PI).translate(prev.x, prev.y, prev.z));
  }

  const mergedTrunks = mergeGeometries(trunkGeos, false);
  if (mergedTrunks) {
    const tm = new THREE.Mesh(mergedTrunks, trunkMat);
    tm.castShadow = true;
    tm.receiveShadow = true;
    group.add(tm);
  }

  const mergedCrowns = mergeGeometries(crownGeos, false);
  if (mergedCrowns) {
    const crownHolder = new THREE.Group();
    crownHolder.userData.isWindCrown = true;
    crownHolder.userData.windPhase = rng() * Math.PI * 2;
    const cm = new THREE.Mesh(mergedCrowns, frondMatOlive);
    cm.castShadow = true;
    cm.receiveShadow = true;
    crownHolder.add(cm);
    group.add(crownHolder);
  }

  return group;
}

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
    color: 0x547935,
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

    // Crown fronds merged into one wind-swaying group
    const frondCount = 8;
    for (let f = 0; f < frondCount; f++) {
      const angle = (f / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.2;
      const frondLen = (0.62 + rng() * 0.18) * hScale;
      let fx = 0;
      let fy = 0.02;
      let pitch = 0.36 - rng() * 0.14;

      for (let p = 0; p < 3; p++) {
        const segL = frondLen / 3;
        const wStart = (1 - p / 3) * 0.16 * hScale + 0.03;
        const wEnd = (1 - (p + 1) / 3) * 0.14 * hScale + 0.01;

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
        blade.applyMatrix4(new THREE.Matrix4().makeRotationZ(pitch));
        blade.applyMatrix4(new THREE.Matrix4().makeTranslation(fx, fy, 0));
        blade.applyMatrix4(new THREE.Matrix4().makeRotationY(angle));
        blade.applyMatrix4(new THREE.Matrix4().makeTranslation(prev.x, prev.y, prev.z));

        crownGeos.push(stripExtraAttrs(blade));
        fx += Math.cos(pitch) * segL * 0.96;
        fy += Math.sin(pitch) * segL * 0.96;
        pitch -= 0.42;
      }
    }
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

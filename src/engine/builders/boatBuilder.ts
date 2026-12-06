import * as THREE from 'three';
import { getNileCenterWorldX } from '../../state/worldState';
import { createRng } from '../../utils/prng';
import { getPixelTexture } from '../textures/pixelTextureFactory';
import { StaticGeometryBatcher, sharedWindowMaterial } from './buildingBuilders';

let boatMatsReady = false;
let hullWoodMat!: THREE.MeshStandardMaterial;
let deckWoodMat!: THREE.MeshStandardMaterial;
let mastWoodMat!: THREE.MeshStandardMaterial;
let sailLinenMat!: THREE.MeshStandardMaterial;
let trimMats!: THREE.MeshStandardMaterial[];

const wakeMat = new THREE.MeshBasicMaterial({
  color: 0xecf4f4,
  transparent: true,
  opacity: 0.42,
  side: THREE.DoubleSide,
  depthWrite: false
});

function ensureBoatMaterials(): void {
  if (boatMatsReady) return;
  const texWood = getPixelTexture('woodPlanks');
  const texFabric = getPixelTexture('stripedFabric');

  hullWoodMat = new THREE.MeshStandardMaterial({
    map: texWood,
    color: 0xc89a70,
    roughness: 0.86,
    flatShading: true
  });

  deckWoodMat = new THREE.MeshStandardMaterial({
    map: texWood,
    color: 0xe6c39c,
    roughness: 0.85,
    flatShading: true
  });

  mastWoodMat = new THREE.MeshStandardMaterial({
    map: texWood,
    color: 0x9c724d,
    roughness: 0.9,
    flatShading: true
  });

  sailLinenMat = new THREE.MeshStandardMaterial({
    color: 0xf7eed8,
    roughness: 0.82,
    side: THREE.DoubleSide,
    flatShading: true
  });

  trimMats = [
    new THREE.MeshStandardMaterial({
      map: texFabric,
      color: 0xe08d76,
      roughness: 0.84,
      flatShading: true
    }),
    new THREE.MeshStandardMaterial({
      map: texFabric,
      color: 0xecd08e,
      roughness: 0.84,
      flatShading: true
    }),
    new THREE.MeshStandardMaterial({
      map: texFabric,
      color: 0x8cc0b8,
      roughness: 0.84,
      flatShading: true
    })
  ];

  boatMatsReady = true;
}

export function buildFeluccaMesh(seed: number): THREE.Group {
  ensureBoatMaterials();
  const rng = createRng(seed);
  const boat = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const accentMat = trimMats[Math.floor(rng() * trimMats.length)];

  // Merge static hull, prow, stern, mast, lantern & awning per material
  const hullGeo = new THREE.CylinderGeometry(0.25, 0.16, 1.42, 7)
    .rotateX(Math.PI * 0.5)
    .scale(1.0, 0.55, 1.0);
  batch.add(hullWoodMat, hullGeo, { pos: [0, 0.05, 0], uvScale: 1.4 });
  batch.add(hullWoodMat, new THREE.ConeGeometry(0.08, 0.36, 5), {
    pos: [0, 0.19, 0.72],
    rot: [Math.PI * 0.28, 0, 0],
    uvScale: 1.4
  });
  batch.add(hullWoodMat, new THREE.ConeGeometry(0.07, 0.28, 5), {
    pos: [0, 0.17, -0.68],
    rot: [-Math.PI * 0.24, 0, 0],
    uvScale: 1.4
  });

  batch.add(deckWoodMat, new THREE.BoxGeometry(0.36, 0.03, 1.08), {
    pos: [0, 0.11, -0.02],
    uvScale: 1.4
  });

  batch.add(accentMat, new THREE.BoxGeometry(0.32, 0.15, 0.34), {
    pos: [0, 0.19, -0.3],
    uvScale: 1.5
  });

  batch.addRepeated(sharedWindowMaterial, new THREE.OctahedronGeometry(0.048, 0), {
    pos: [0, 0.28, 0.58]
  });

  const mastH = 1.08 + rng() * 0.16;
  batch.add(mastWoodMat, new THREE.CylinderGeometry(0.022, 0.03, mastH, 5), {
    pos: [0, 0.1 + mastH * 0.5, 0.12],
    rot: [0.08, 0, 0],
    uvScale: 1.4
  });

  batch.flushInto(boat);

  const sailPivot = new THREE.Group();
  sailPivot.position.set(0, 0.74, 0.12);
  sailPivot.userData.isWindCrown = true;
  sailPivot.userData.windPhase = rng() * Math.PI * 2;

  const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 1.44, 5), mastWoodMat);
  spar.rotation.x = Math.PI * 0.3;
  spar.position.set(0, 0.08, -0.04);
  spar.castShadow = true;
  sailPivot.add(spar);

  const belly = (rng() > 0.5 ? 1 : -1) * 0.17;
  const sailGeo = new THREE.BufferGeometry();
  const v = new Float32Array([
    0.0, 0.5, -0.54,
    belly, 0.06, -0.02,
    0.0, -0.34, 0.56,

    0.0, 0.5, -0.54,
    0.0, -0.44, -0.46,
    belly, 0.06, -0.02,

    belly, 0.06, -0.02,
    0.0, -0.44, -0.46,
    0.0, -0.34, 0.56
  ]);
  sailGeo.setAttribute('position', new THREE.BufferAttribute(v, 3));
  sailGeo.computeVertexNormals();

  const sailMesh = new THREE.Mesh(sailGeo, sailLinenMat);
  sailMesh.castShadow = true;
  sailPivot.add(sailMesh);
  boat.add(sailPivot);

  const wakeGeo = new THREE.BufferGeometry();
  const wv = new Float32Array([
    0, 0.015, -0.55,
    -0.36, 0.015, -1.65,
    0, 0.015, -1.35,

    0, 0.015, -0.55,
    0, 0.015, -1.35,
    0.36, 0.015, -1.65
  ]);
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(wv, 3));
  const wake = new THREE.Mesh(wakeGeo, wakeMat);
  boat.add(wake);

  return boat;
}

export function createNileBoatSpline(laneOffset = 0, reverse = false, centerAtZ = getNileCenterWorldX): THREE.CatmullRomCurve3 {
  const points: THREE.Vector3[] = [];
  const startZ = -46;
  const endZ = 46;
  const steps = 32;

  for (let i = 0; i <= steps; i++) {
    const t = reverse ? 1 - i / steps : i / steps;
    const z = startZ + t * (endZ - startZ);
    const x = centerAtZ(z) + laneOffset;
    points.push(new THREE.Vector3(x, 0.02, z));
  }

  return new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
}

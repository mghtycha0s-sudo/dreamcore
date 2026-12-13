import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DAWN_POOL_RADIUS, DAWN_SKY_Z, DAWN_WATER_Y, DAWN_YAW, dawnOpening, dawnWater } from '../shaders/dawnTemple';
import { pastelMaterial, sharedLampMaterial, StaticGeometryBatcher } from './buildingBuilders';
import { moonPalette } from './moonHouse';
import { moonBrass } from './stationArchitecture';

type Point = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);

/** The two folds and their gold inlays follow the same curves on both faces. */
function addWing(batch: StaticGeometryBatcher, sign: number, body: THREE.Material, cap: THREE.Material): void {
  const gold = moonBrass();
  const wing = new THREE.Shape();
  wing.moveTo(0.43, 0.18);
  wing.bezierCurveTo(0.42, 0.67, 0.76, 0.93, 0.72, 1.49);
  wing.bezierCurveTo(0.69, 1.91, 0.78, 2.26, 1.02, 2.43);
  wing.quadraticCurveTo(1.09, 2.47, 1.09, 2.37);
  wing.bezierCurveTo(1.02, 1.48, 1.33, 1.0, 1.20, 0.18);
  wing.closePath();

  const relief = new THREE.Shape();
  relief.moveTo(0.62, 0.18);
  relief.bezierCurveTo(0.57, 0.82, 1.04, 0.96, 1.21, 1.61);
  relief.quadraticCurveTo(1.24, 1.68, 1.27, 1.58);
  relief.bezierCurveTo(1.32, 1.08, 1.32, 0.53, 1.23, 0.18);
  relief.closePath();
  // Rotate mirrored extrusions instead of flipping their triangle winding.
  const shell = (shape: THREE.Shape, mat: THREE.Material, z: number, depth: number) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth, curveSegments: 14, bevelSegments: 3, bevelSize: 0.045, bevelThickness: 0.045
    });
    geo.translate(0, 0, -depth / 2);
    if (sign < 0) geo.rotateY(Math.PI);
    batch.add(mat, geo, { pos: [0, 0, z] });
  };
  shell(wing, body, -0.50, 0.40);
  shell(relief, cap, -0.21, 0.26);

  // Fine sunrise lines in the plaster.
  const point = (x: number, y: number, z: number) => new THREE.Vector3(sign * x, y, z);
  const inlay = (path: THREE.Vector3[], width: number) =>
    batch.add(gold, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 22, width, 6, false));
  inlay([point(0.57, 0.29, -0.25), point(0.69, 0.82, -0.25), point(0.83, 1.43, -0.25),
    point(0.855, 1.98, -0.25), point(1.012, 2.32, -0.25)], 0.013);
  for (const x of [0.78, 0.955, 1.13]) {
    const h = 0.65 + (x - 0.78) * 1.66;
    inlay([point(x, 0.25, -0.030), point(x + 0.01, h * 0.69, -0.030), point(x + 0.068, h, -0.030)], 0.011);
    batch.add(sharedLampMaterial, new THREE.OctahedronGeometry(0.032), {
      pos: [sign * (x + 0.068), h, -0.03], scale: [1, 1.85, 0.6]
    });
  }
}

/** A small brass crescent set into the near lip, opposite the rising sun. */
function addCrescent(batch: StaticGeometryBatcher, stone: THREE.Material): void {
  batch.add(stone, new THREE.CylinderGeometry(0.166, 0.16, 0.032, 32), { pos: [0, 0.227, 1.305] });
  const moon = new THREE.Shape();
  moon.moveTo(-0.122, 0.042);
  moon.bezierCurveTo(-0.096, -0.15, 0.096, -0.15, 0.122, 0.042);
  moon.bezierCurveTo(0.068, -0.044, -0.068, -0.044, -0.122, 0.042);
  batch.add(moonBrass(), new THREE.ShapeGeometry(moon, 18), {
    pos: [0, 0.244, 1.3], rot: [-Math.PI / 2, 0, 0]
  });
}

export function buildDawnTemple(seed: number): THREE.Group {
  const root = new THREE.Group();
  const sanctuary = new THREE.Group();
  // Face the initial isometric view. The placement system rotates the root.
  sanctuary.rotation.y = DAWN_YAW;
  root.add(sanctuary);
  const batch = new StaticGeometryBatcher();
  const palette = moonPalette(seed);
  const body = pastelMaterial(palette.wall);
  const cap = pastelMaterial(palette.roof);
  const stone = pastelMaterial(0xffe6ce);
  const gold = moonBrass();
  const floor = (mat: THREE.Material, radius: number, y: number, h: number) =>
    batch.add(mat, new THREE.CylinderGeometry(radius, radius, h, 72), { pos: [0, y, 0] });
  floor(stone, 1.47, 0.042, 0.09);
  floor(gold, 1.442, 0.099, 0.024);
  floor(body, 1.425, 0.131, 0.046);
  batch.add(stone, new THREE.TorusGeometry(1.354, 0.08, 10, 80), {
    pos: [0, 0.16, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.75]
  });
  batch.add(gold, new THREE.TorusGeometry(1.302, 0.012, 6, 80), {
    pos: [0, 0.206, 0], rot: [Math.PI / 2, 0, 0]
  });
  addCrescent(batch, pastelMaterial(palette.accent));
  // Keep the circular water footprint axis-aligned for WaterLightField and
  // IndirectLightField. A rotated bounding square would overstate its radius.
  const water = new THREE.Mesh(new THREE.CircleGeometry(DAWN_POOL_RADIUS, 72).rotateX(-Math.PI / 2), dawnWater());
  water.position.y = DAWN_WATER_Y;
  water.userData.waterSurface = true;
  water.userData.noAO = true;
  root.add(water);

  for (const sign of [-1, 1]) addWing(batch, sign, body, cap);
  const opening = new THREE.Shape();
  opening.moveTo(-0.83, 0.154);
  opening.lineTo(-0.83, 1.42);
  opening.absarc(0, 1.42, 0.83, Math.PI, 0, true);
  opening.lineTo(0.83, 0.154);
  opening.closePath();
  const lights: THREE.BufferGeometry[] = [new THREE.ShapeGeometry(opening, 36).translate(0, 0, DAWN_SKY_Z)];
  for (const [radius, tube, mat] of [[0.855, 0.056, stone], [0.81, 0.014, gold]] as const) {
    batch.add(mat, new THREE.TorusGeometry(radius, tube, 10, 52, Math.PI),
      { pos: [0, 1.42, DAWN_SKY_Z] });
  }

  // Seven floating-looking marble steps. Narrow lines of light cross them in
  // succession as the sun clears the ridge.
  for (let i = 0; i < 7; i++) {
    const width = 1.1 - i * 0.06;
    const h = 0.073 * (i + 1);
    const z = 0.498 - 0.16 * i;
    const pos: Point = [0, DAWN_WATER_Y + h / 2 - 0.014, z];
    batch.add(stone, new RoundedBoxGeometry(width, h + 0.028, 0.178, 2, 0.017), { pos });
    lights.push(new THREE.PlaneGeometry(width - 0.075, 0.014).translate(0, DAWN_WATER_Y + h - 0.034, z + 0.09));
  }
  sanctuary.add(new THREE.Mesh(mergeGeometries(lights), dawnOpening()));
  for (const geo of lights) geo.dispose();
  batch.flushInto(sanctuary);
  root.userData.bounceColor = body.color;
  root.userData.nightLightOffset = new THREE.Vector3(0, 0.91, 0.12).applyAxisAngle(UP, DAWN_YAW);
  root.userData.nightLightColor = 0xff9348;
  root.userData.nightLightPriority = 1.2;
  return root;
}

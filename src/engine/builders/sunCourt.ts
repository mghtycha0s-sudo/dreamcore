import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  COURT_RADIUS, COURT_RIM_RADIUS, COURT_RIM_Y, COURT_WATER_Y, SUN_HEIGHT, SUN_RADIUS, courtSun, courtWater
} from '../shaders/sunCourt';
import { pastelMaterial, sharedLampMaterial, sharedWindowMaterial, StaticGeometryBatcher } from './buildingBuilders';
import { moonBrass, stationCream, stationRose } from './stationArchitecture';

type Point = [number, number, number];

// Keep the twelve seed slots, alternating warm and cool stone. The existing
// plaster finish adds a fine pearly rim when material shimmer is enabled.
const COURT_PALETTES = [
  { name: 'Elfenbein',   wall: 0xf4e4c9, roof: 0xfff1dc, accent: 0xc3a38e },
  { name: 'Opal',        wall: 0xbcded8, roof: 0xd8eee7, accent: 0x829fa4 },
  { name: 'Morgenröte',  wall: 0xf4c6b7, roof: 0xffdfd1, accent: 0xbf8d86 },
  { name: 'Mondstein',   wall: 0xd1c9e6, roof: 0xe7dff4, accent: 0x9e91b3 },
  { name: 'Champagner',  wall: 0xefd8ab, roof: 0xfce9c4, accent: 0xbd997a },
  { name: 'Porzellan',   wall: 0xd5e3ed, roof: 0xe8f2f7, accent: 0x92a2b9 },
  { name: 'Rosenquarz',  wall: 0xecc5d0, roof: 0xf9dce6, accent: 0xb78b9b },
  { name: 'Salbei',      wall: 0xc8d7bf, roof: 0xe1ead5, accent: 0x8c9f8d },
  { name: 'Aprikose',    wall: 0xf2c69f, roof: 0xffdfbf, accent: 0xc18e75 },
  { name: 'Alabaster',   wall: 0xeeeae3, roof: 0xfaf8f1, accent: 0xb3a7a5 },
  { name: 'Sandstein',   wall: 0xe1c8b3, roof: 0xf2dfcb, accent: 0xab8b7d },
  { name: 'Perlmutt',    wall: 0xf1dce0, roof: 0xfcebed, accent: 0xb59ba7 }
] as const;

/** A rounded canopy with an open centre. The brass dial sits on the plaster,
 * so the changing sky and the inside of the court can be seen through it. */
function canopy(): THREE.BufferGeometry {
  const plan = new THREE.Shape();
  const h = 1.19, s = 0.89;
  plan.moveTo(-s, -h);
  plan.lineTo(s, -h);
  plan.quadraticCurveTo(h, -h, h, -s);
  plan.lineTo(h, s);
  plan.quadraticCurveTo(h, h, s, h);
  plan.lineTo(-s, h);
  plan.quadraticCurveTo(-h, h, -h, s);
  plan.lineTo(-h, -s);
  plan.quadraticCurveTo(-h, -h, -s, -h);
  const well = new THREE.Path();
  well.absarc(0, 0, COURT_RIM_RADIUS, 0, 2 * Math.PI, true);
  plan.holes.push(well);
  return new THREE.ExtrudeGeometry(plan, {
    depth: 0.103, bevelSize: 0.022, bevelThickness: 0.022, bevelSegments: 3, curveSegments: 20
  }).rotateX(-Math.PI / 2);
}

export function buildSunCourt(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const count = COURT_PALETTES.length;
  const { wall, roof, accent } = COURT_PALETTES[((Math.trunc(seed) % count) + count) % count];
  const plaster = pastelMaterial(wall);
  const cap = pastelMaterial(roof);
  const shade = pastelMaterial(accent);
  const cream = pastelMaterial(0xffe6d1);
  const gold = moonBrass();
  const box = (mat: THREE.Material, size: Point, pos: Point, radius: number, yaw = 0) =>
    batch.add(mat, new RoundedBoxGeometry(...size, 2, radius), { pos, rot: [0, yaw, 0] });
  const ring = (mat: THREE.Material, radius: number, tube: number, y: number, arc = Math.PI * 2) =>
    batch.add(mat, new THREE.TorusGeometry(radius, tube, 7, 72, arc).rotateZ(0.64), {
      pos: [0, y, 0], rot: [-Math.PI / 2, 0, 0]
    });

  // One short stair per street front, all aligned with the surrounding houses.
  box(cream, [2.41, 0.112, 2.41], [0, 0.052, 0], 0.05);
  box(cap, [2.32, 0.075, 2.32], [0, 0.142, 0], 0.035);
  const vault = new THREE.Shape();
  vault.moveTo(-0.56, 1.018);
  vault.lineTo(-0.56, 0.18);
  vault.lineTo(-0.46, 0.18);
  vault.lineTo(-0.46, 0.485);
  vault.absarc(0, 0.485, 0.46, Math.PI, 0, true);
  vault.lineTo(0.46, 0.18);
  vault.lineTo(0.56, 0.18);
  vault.lineTo(0.56, 1.018);
  vault.closePath();

  for (let i = 0; i < 4; i++) {
    const yaw = i * Math.PI / 2;
    const at = (x: number, y: number, z: number): Point =>
      [x * Math.cos(yaw) + z * Math.sin(yaw), y, z * Math.cos(yaw) - x * Math.sin(yaw)];
    for (let k = 0; k < 3; k++) {
      const height = 0.059 * (k + 1);
      box(cream, [1.01 - 0.05 * k, height, 0.151], at(0, height / 2, 1.414 - 0.137 * k), 0.014, yaw);
    }

    // Broad corner rooms, joined by a real passage on each side.
    box(plaster, [0.693, 0.809, 0.693], at(0.796, 0.57, 0.796), 0.105, yaw);
    batch.add(plaster, new THREE.ExtrudeGeometry(vault, {
      depth: 0.264, bevelEnabled: false, curveSegments: 24
    }), { pos: at(0, 0, 0.866), rot: [0, yaw, 0] });
    batch.add(gold, new THREE.TorusGeometry(0.465, 0.011, 6, 32, Math.PI), {
      pos: at(0, 0.485, 1.134), rot: [0, yaw, 0]
    });
    batch.add(stationCream(), new THREE.TorusGeometry(0.444, 0.021, 7, 32, Math.PI), {
      pos: at(0, 0.485, 1.045), rot: [0, yaw, 0]
    });
    for (const sign of [-1, 1]) {
      box(gold, [0.022, 0.315, 0.02], at(sign * 0.465, 0.332, 1.132), 0.007, yaw);
      box(stationCream(), [0.042, 0.315, 0.042], at(sign * 0.444, 0.332, 1.045), 0.01, yaw);
      // Narrow luminous slots repeat the proportions of the Moon House.
      for (const x of [0.739, 0.876]) {
        box(shade, [0.087, 0.399, 0.018], at(sign * x, 0.558, 1.144), 0.009, yaw);
        batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.058, 0.368, 0.016),
          { pos: at(sign * x, 0.558, 1.151), rot: [0, yaw, 0] });
      }
    }
    box(shade, [0.637, 0.078, 0.637], at(0.794, 0.985, 0.794), 0.032, yaw);
    box(stationRose(), [0.643, 0.022, 0.643], at(0.794, 0.99, 0.794), 0.011, yaw);
  }

  // The incomplete outer orbit echoes the Moon House roof.
  batch.add(cap, canopy(), { pos: [0, 1.037, 0] });
  ring(stationCream(), COURT_RIM_RADIUS, 0.037, COURT_RIM_Y);
  ring(gold, 0.801, 0.017, 1.164);
  ring(gold, 1.065, 0.009, 1.165, Math.PI * 1.78);
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16;
    const length = i % 4 === 0 ? 0.184 : i % 2 === 0 ? 0.11 : 0.058;
    const r = 0.842 + length / 2;
    batch.add(gold, new THREE.BoxGeometry(0.016, 0.012, length), {
      pos: [r * Math.sin(a), 1.165, r * Math.cos(a)], rot: [0, a, 0]
    });
    if (i % 8 === 4 && i !== 28) {
      batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.03, 10, 6), {
        pos: [1.135 * Math.sin(a), 1.17, 1.135 * Math.cos(a)]
      });
    }
  }
  // A small crescent inlaid in the corner nearest the initial camera.
  const crescent = new THREE.Shape();
  crescent.moveTo(-0.119, 0.035);
  crescent.bezierCurveTo(-0.101, -0.13, 0.101, -0.13, 0.119, 0.035);
  crescent.bezierCurveTo(0.06, -0.049, -0.06, -0.049, -0.119, 0.035);
  batch.add(gold, new THREE.ShapeGeometry(crescent, 14).rotateX(-Math.PI / 2),
    { pos: [-0.86, 1.165, 0.86], rot: [0, -Math.PI / 4, 0] });
  ring(gold, COURT_RADIUS, 0.021, COURT_WATER_Y);
  batch.flushInto(root);

  const water = new THREE.Mesh(new THREE.CircleGeometry(COURT_RADIUS, 64).rotateX(-Math.PI / 2), courtWater());
  water.position.y = COURT_WATER_Y;
  water.userData.waterSurface = true;
  water.userData.noAO = true;
  const sun = new THREE.Mesh(new THREE.SphereGeometry(SUN_RADIUS, 48, 32), courtSun());
  sun.position.y = SUN_HEIGHT;
  sun.userData.noAO = true;
  root.add(water, sun);
  root.userData.bounceColor = plaster.color;
  root.userData.nightLightOffset = new THREE.Vector3(0, 1.32, 0);
  root.userData.nightLightColor = 0xffa354;
  root.userData.nightLightPriority = 1.2;
  return root;
}

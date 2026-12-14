import * as THREE from 'three';
import { withMaterialShimmer } from '../shaders/materialShimmer';
import type { PrismaJoint } from '../shaders/prismaFusion';
import { surrealMode } from '../surrealFlag';
import { addSeat } from '../seats';
import { createRng } from '../../utils/prng';
import {
  PAVING_HEIGHT, StaticGeometryBatcher, elsewhereMaterial, orbMaterial, pastelMaterial,
  pavingMaterial, pick, sharedLampMaterial, sharedWindowMaterial
} from './buildingBuilders';

type Point = [number, number, number];

const CREAM = 0xffe6c6;
const BRASS = 0xbd854d;
const ORIGINAL_PAVILION_COLORS = [0x6daaa1, 0xab87b7, 0xd88787];
// Surreal-Test: a light peach roof instead of the teal one
const SURREAL_PAVILION_COLORS = [0xf7bba0, 0xab87b7, 0xd88787];
const enamel = new Map<number, THREE.MeshPhysicalMaterial>();

function glaze(color: number): THREE.MeshPhysicalMaterial {
  let material = enamel.get(color);
  if (!material) {
    material = withMaterialShimmer(new THREE.MeshPhysicalMaterial({
      color, metalness: 0.22, roughness: 0.31, clearcoat: 0.72, clearcoatRoughness: 0.23
    }), 'ceramic');
    enamel.set(color, material);
  }
  return material;
}

function box(batch: StaticGeometryBatcher, material: THREE.Material, size: Point, pos: Point, rot?: Point): void {
  batch.add(material, new THREE.BoxGeometry(...size), { pos, rot });
}

function drum(batch: StaticGeometryBatcher, material: THREE.Material, top: number, bottom: number,
  height: number, pos: Point, sides = 24, prismaJoint?: PrismaJoint): void {
  batch.add(material, new THREE.CylinderGeometry(top, bottom, height, sides), { pos, prismaJoint });
}

function hoop(batch: StaticGeometryBatcher, material: THREE.Material, radius: number, thickness: number,
  pos: Point, rot: Point = [-Math.PI / 2, 0, 0]): void {
  batch.add(material, new THREE.TorusGeometry(radius, thickness, 7, 36), { pos, rot });
}

/** A tiled, open pavilion with a warm lamp suspended below its glazed canopy. */
export function buildLanternPavilion(seed: number): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const accent = pick(rng, surrealMode() ? SURREAL_PAVILION_COLORS : ORIGINAL_PAVILION_COLORS);
  const frame = pastelMaterial(0x465269);
  const cream = pastelMaterial(CREAM);
  const brass = glaze(BRASS);
  const tile = pavingMaterial(1);
  const post = glaze(accent);

  box(batch, tile, [1.73, PAVING_HEIGHT, 1.73], [0, PAVING_HEIGHT / 2, 0]);
  box(batch, cream, [1.58, 0.06, 1.58], [0, 0.055, 0]);
  box(batch, tile, [1.52, 0.017, 1.52], [0, 0.092, 0]);
  for (const z of [-0.88, 0.88]) {
    box(batch, tile, [0.83, 0.037, 0.24], [0, 0.019, z]);
    box(batch, cream, [0.81, 0.025, 0.13], [0, 0.059, Math.sign(z) * 0.82]);
  }
  for (const x of [-0.62, 0.62]) {
    for (const z of [-0.62, 0.62]) {
      drum(batch, cream, 0.115, 0.135, 0.11, [x, 0.15, z], 8);
      drum(batch, post, 0.052, 0.068, 0.88, [x, 0.62, z], 10);
      drum(batch, brass, 0.089, 0.066, 0.06, [x, 1.07, z], 8);
      box(batch, frame, [0.26, 0.044, 0.045], [x, 0.99, z], [0, 0, x < 0 ? 0.26 : -0.26]);
      box(batch, cream, [0.135, 0.038, 0.13], [x, 0.28, z]);
    }
    box(batch, frame, [0.12, 0.13, 0.64], [x, 0.15, 0]);
    box(batch, pastelMaterial(0xf1baaa), [0.17, 0.042, 0.73], [x, 0.224, 0]);
  }

  box(batch, cream, [1.56, 0.07, 1.56], [0, 1.11, 0]);
  box(batch, brass, [1.59, 0.028, 1.59], [0, 1.165, 0]);
  batch.add(post, new THREE.CylinderGeometry(0.39, 1.09, 0.30, 4), {
    pos: [0, 1.314, 0], rot: [0, Math.PI / 4, 0]
  });
  box(batch, cream, [0.59, 0.075, 0.59], [0, 1.486, 0]);
  drum(batch, brass, 0.036, 0.082, 0.12, [0, 1.56, 0], 10);
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.047, 12, 8), { pos: [0, 1.64, 0] });
  for (const z of [-0.792, 0.792]) {
    for (let i = -2; i <= 2; i++) {
      box(batch, i === 0 ? sharedLampMaterial : cream, [0.044, 0.044, 0.016],
        [i * 0.135, 1.15, z], [0, 0, Math.PI / 4]);
    }
  }
  drum(batch, brass, 0.012, 0.012, 0.18, [0, 0.995, 0], 8);
  hoop(batch, brass, 0.15, 0.014, [0, 0.88, 0]);
  const stone = orbMaterial(pick(rng, [0xffae6a, 0xe9a4c5, 0xffda8c]));
  batch.add(stone, new THREE.IcosahedronGeometry(0.125, 1), { pos: [0, 0.80, 0], scale: [0.94, 1.20, 0.94] });
  batch.flushInto(group);
  group.userData.nightLightOffset = new THREE.Vector3(0, 0.88, 0.18);
  group.userData.nightLightColor = 0xffad73;
  group.userData.nightLightPriority = 1.0;
  // Two places on each cushioned bench, facing the glowing stone
  for (const x of [-0.62, 0.62]) {
    for (const z of [-0.18, 0.18]) {
      addSeat(group, { object: group, local: new THREE.Vector3(x, 0.245, z), face: new THREE.Vector3(-Math.sign(x), 0, 0), pose: 'sit' });
    }
  }
  return group;
}

/** A little rotating telescope inside an open crescent of glazed copper. */
export function buildMoonObservatory(seed: number): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const cream = pastelMaterial(CREAM);
  const brass = glaze(BRASS);
  const slate = pastelMaterial(0x545e78);
  const accent = glaze(pick(rng, [0x588d8e, 0x7f739f, 0x6889a0]));
  const lit = orbMaterial(0xf2bb91);
  const panels = 12;
  const cornice = { height: 0.875, radius: 0.73 };

  drum(batch, pavingMaterial(2), 0.84, 0.94, 0.12, [0, 0.06, 0], panels);
  drum(batch, cream, 0.73, 0.78, 0.82, [0, 0.52, 0], panels, cornice);
  drum(batch, accent, 0.76, 0.77, 0.10, [0, 0.25, 0], panels);
  drum(batch, slate, 0.75, 0.77, 0.09, [0, 0.92, 0], panels, cornice);
  hoop(batch, brass, 0.744, 0.018, [0, 0.972, 0]);
  box(batch, pavingMaterial(2), [0.47, 0.05, 0.44], [0, 0.023, 0.77]);
  box(batch, slate, [0.30, 0.44, 0.06], [0, 0.36, 0.73]);
  box(batch, sharedWindowMaterial, [0.16, 0.18, 0.015], [0, 0.44, 0.766]);
  for (const angle of [-Math.PI * 0.73, -Math.PI * 0.36, Math.PI * 0.36, Math.PI * 0.73]) {
    const x = Math.sin(angle) * 0.73;
    const z = Math.cos(angle) * 0.73;
    hoop(batch, brass, 0.102, 0.014, [x, 0.63, z], [0, angle, 0]);
    batch.add(sharedWindowMaterial, new THREE.CircleGeometry(0.094, 18), {
      pos: [x, 0.63, z], rot: [0, angle, 0]
    });
  }
  for (const x of [-0.25, 0.25]) {
    drum(batch, brass, 0.021, 0.035, 0.22, [x, 0.58, 0.75], 8);
    batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.047, 12, 8), { pos: [x, 0.68, 0.75] });
  }
  batch.flushInto(group);

  const rotor = new THREE.Group();
  rotor.position.y = 0.99;
  group.add(rotor);
  const moving = new StaticGeometryBatcher();
  const gap = 1.26;
  moving.add(accent, new THREE.SphereGeometry(0.72, 36, 14, gap / 2, Math.PI * 2 - gap, 0, Math.PI / 2), {
    scale: [1, 0.91, 1]
  });
  for (const phi of [gap / 2, Math.PI * 2 - gap / 2, 2.45, 3.70]) {
    const points = Array.from({ length: 15 }, (_, i) => {
      const a = i / 14 * Math.PI / 2;
      return new THREE.Vector3(-0.725 * Math.cos(phi) * Math.sin(a), 0.659 * Math.cos(a), 0.725 * Math.sin(phi) * Math.sin(a));
    });
    moving.add(brass, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 16, 0.016, 6));
  }

  const tube = new THREE.Group();
  tube.position.set(-0.43, 0.50, 0);
  tube.rotation.z = Math.PI / 3;
  const telescope = new StaticGeometryBatcher();
  drum(telescope, slate, 0.13, 0.10, 0.93, [0, 0, 0], 20);
  drum(telescope, brass, 0.159, 0.135, 0.073, [0, 0.47, 0], 20);
  drum(telescope, accent, 0.121, 0.121, 0.05, [0, 0.507, 0], 24);
  hoop(telescope, lit, 0.105, 0.008, [0, 0.534, 0]);
  telescope.flushInto(tube);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.104, 28), elsewhereMaterial(1));
  lens.rotation.x = -Math.PI / 2;
  lens.position.y = 0.533;
  lens.userData.noAO = true;
  tube.add(lens);
  rotor.add(tube);
  drum(moving, cream, 0.054, 0.083, 0.14, [0, 0.72, 0], 10);
  moving.add(lit, new THREE.SphereGeometry(0.048, 12, 8), { pos: [0, 0.81, 0] });
  moving.flushInto(rotor);

  const bearing = -0.62 + rng() * 0.36;
  const animate = (time: number) => { rotor.rotation.y = bearing + Math.sin(time * 0.145 + bearing) * 0.34; };
  group.userData.animateRide = animate;
  group.userData.nightLightOffset = new THREE.Vector3(0, 0.66, 0.63);
  group.userData.nightLightColor = 0xffb378;
  group.userData.nightLightPriority = 1.2;
  animate(0);
  return group;
}

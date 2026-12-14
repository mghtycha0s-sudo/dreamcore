import * as THREE from 'three';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher, pastelMaterial } from '../buildingBuilders';
import { beam, buildHorse, cylinder, glow, lacquer, setMotion } from '../parkBuilders';

/*
 * Legacy (retired with the Surreal-Test toggle on 2026-12-13): the original
 * lacquered carousel with a striped tent canopy, as drawn in "Original" mode.
 * Not registered any more; the build menu's "Karussell" now uses builtCarousel.ts.
 */

const CAROUSEL_STYLES = [
  { a: 0xf3a7bb, b: 0xfbf3e6, column: 0xc9b6e4, deck: 0xf2e2d2, edge: 0xe8b7c6 },
  { a: 0x9fc6e8, b: 0xf6f1fb, column: 0xf3b7c8, deck: 0xeee4ee, edge: 0xc9b6e4 },
  { a: 0xa9dcc0, b: 0xf2f8f3, column: 0xf5c9a0, deck: 0xf3e8d6, edge: 0xa9d6c6 }
];
const HORSE_COLORS = [0xfbf3e6, 0xf3a7bb, 0xc9b6e4, 0x9fc6e8, 0xfbf3e6, 0xa9dcc0, 0xf5c9a0, 0xf6f1fb];
const POLE_GOLD = 0xf2d27a;

export function ORIGINAL_buildParkCarousel(seed: number): THREE.Group {
  const root = new THREE.Group();
  const style = CAROUSEL_STYLES[seed % CAROUSEL_STYLES.length];
  const stripeA = lacquer(style.a), stripeB = lacquer(style.b), column = lacquer(style.column);
  const gold = lacquer(POLE_GOLD);
  const R = 0.9, floorY = 0.14, roofY = 1.36;

  // Static base: rosy plinth with a step ring all around
  const base = new StaticGeometryBatcher();
  cylinder(base, pastelMaterial(style.edge), R + 0.05, R + 0.07, 0.06, [0, 0.03, 0]);
  cylinder(base, pastelMaterial(style.deck), R - 0.01, R, 0.05, [0, 0.085, 0]);
  base.flushInto(root);

  // Everything above turns: floor, column, canopy, horses and moon seats
  const rotor = new THREE.Group();
  const top = new StaticGeometryBatcher();
  cylinder(top, pastelMaterial(style.deck), R - 0.04, R - 0.04, 0.03, [0, floorY - 0.015, 0]);
  top.add(stripeA, new THREE.TorusGeometry(R - 0.045, 0.014, 6, 64), { pos: [0, floorY, 0], rot: [-Math.PI / 2, 0, 0] });
  top.add(stripeA, new THREE.TorusGeometry(0.45, 0.01, 6, 48), { pos: [0, floorY + 0.002, 0], rot: [-Math.PI / 2, 0, 0] });
  // Centre column with cream bands and a ring of lights under the canopy
  cylinder(top, column, 0.12, 0.14, roofY - floorY, [0, (roofY + floorY) / 2, 0]);
  for (const y of [floorY + 0.06, 0.62, roofY - 0.08]) {
    top.add(stripeB, new THREE.TorusGeometry(0.135, 0.022, 8, 24), { pos: [0, y, 0], rot: [-Math.PI / 2, 0, 0] });
  }
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    glow(top, 0.022, [Math.cos(a) * 0.15, roofY - 0.15, Math.sin(a) * 0.15]);
  }
  // Canopy: twelve alternating stripes rising to a crown, a ring under the rim
  const stripes = 12, roofH = 0.5;
  for (let k = 0; k < stripes; k++) {
    top.add(k % 2 ? stripeB : stripeA,
      new THREE.CylinderGeometry(0.07, R + 0.02, roofH, 3, 1, true, k * Math.PI * 2 / stripes, Math.PI * 2 / stripes),
      { pos: [0, roofY + roofH / 2, 0] });
  }
  cylinder(top, column, R + 0.02, R + 0.02, 0.02, [0, roofY + 0.005, 0]);
  top.add(stripeB, new THREE.CylinderGeometry(R + 0.025, R + 0.025, 0.09, 64, 1, true), { pos: [0, roofY - 0.035, 0] });
  top.add(gold, new THREE.TorusGeometry(R + 0.028, 0.012, 6, 64), { pos: [0, roofY + 0.01, 0], rot: [-Math.PI / 2, 0, 0] });
  // Scalloped valance with a light in every scallop
  const scallops = 24;
  for (let k = 0; k < scallops; k++) {
    const a = (k + 0.5) * Math.PI * 2 / scallops;
    const x = Math.cos(a) * (R + 0.025), z = Math.sin(a) * (R + 0.025);
    top.add(k % 2 ? stripeA : column, new THREE.SphereGeometry(0.12, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), {
      pos: [x, roofY - 0.075, z], rot: [0, Math.PI / 2 - a, 0], scale: [1, 0.55, 0.22]
    });
    glow(top, 0.024, [Math.cos(a) * (R + 0.05), roofY - 0.035, Math.sin(a) * (R + 0.05)]);
  }
  // Crown: lacquer ball with a light on a gold spire
  cylinder(top, gold, 0.06, 0.08, 0.05, [0, roofY + roofH + 0.01, 0]);
  top.add(stripeA, new THREE.SphereGeometry(0.075, 14, 10), { pos: [0, roofY + roofH + 0.09, 0] });
  beam(top, gold, new THREE.Vector3(0, roofY + roofH + 0.15, 0), new THREE.Vector3(0, roofY + roofH + 0.26, 0), 0.01);
  glow(top, 0.04, [0, roofY + roofH + 0.29, 0]);

  // Horses on golden poles, bobbing up and down in turn
  const horses: THREE.Group[] = [];
  const ringR = 0.66, horseY = 0.54;
  const mane = lacquer(style.column);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const dx = Math.cos(a), dz = Math.sin(a);
    beam(top, gold, new THREE.Vector3(dx * ringR, floorY, dz * ringR), new THREE.Vector3(dx * ringR, roofY, dz * ringR), 0.011);
    const horse = buildHorse(HORSE_COLORS[(i + seed) % HORSE_COLORS.length], i % 2 ? stripeA : column, mane);
    horse.position.set(dx * ringR, horseY, dz * ringR);
    horse.scale.setScalar(1.3);
    // Nose leads in the direction the floor turns
    horse.rotation.y = Math.atan2(-dx, -dz);
    rotor.add(horse);
    horses.push(horse);
    addSeat(root, { object: horse, local: new THREE.Vector3(0, 0.07, 0), face: new THREE.Vector3(1, 0, 0), pose: 'ride' });
  }
  // Inner ring: four crescent moons to sit in
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * Math.PI / 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const yaw = Math.atan2(-dx, -dz);
    top.add(lacquer(0xf6dc8a), new THREE.TorusGeometry(0.1, 0.04, 10, 20, Math.PI * 1.15), {
      pos: [dx * 0.34, floorY + 0.14, dz * 0.34], rot: [0, yaw, Math.PI * 0.93]
    });
    glow(top, 0.018, [dx * 0.34, floorY + 0.27, dz * 0.34]);
    addSeat(root, {
      object: rotor, local: new THREE.Vector3(dx * 0.34, floorY + 0.06, dz * 0.34),
      face: new THREE.Vector3(-dz, 0, dx), pose: 'ride'
    });
  }
  top.flushInto(rotor);
  root.add(rotor);

  setMotion(root, elapsed => {
    rotor.rotation.y = -elapsed * 0.32 - seed % 12;
    horses.forEach((horse, i) => {
      const t = elapsed * 1.7 + i * Math.PI / 2;
      horse.position.y = horseY + Math.sin(t) * 0.055;
      horse.rotation.z = Math.cos(t) * 0.08;
    });
  });
  return root;
}

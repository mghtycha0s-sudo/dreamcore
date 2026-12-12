import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { buildHorse } from '../parkBuilders';
import { calmGlow } from './mysticKit';
import { BUILT_STYLES, CREAM, disc, roofTone, stripedCone, stucco, valance } from './builtKit';

/*
 * Surreal-Test Karussell (`park_carousel`, 2×2), built like the city:
 * "Markisenkarussell". A classic carousel in the houses' matte stucco: a
 * striped canopy like the shop awnings with a scalloped valance, a band of
 * calm bulbs, a round centre drum with cream rings, cream poles and horses
 * in cream and the house colours, two-seat benches on the inner ring, a round
 * stucco dais with steps. Replaces the "Sternenkarussell" (surrealCarousel.ts,
 * kept as it was). Same size, seats and motion.
 */

export function buildBuiltCarousel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const style = BUILT_STYLES[seed % BUILT_STYLES.length];
  const wall = stucco(style.wall), deep = stucco(style.deep), cream = stucco(CREAM);
  const roof = stucco(roofTone(style.wall)), accent = stucco(style.accent);
  const light = calmGlow(0xfff0d6);
  const R = 0.9, floorY = 0.14, roofY = 1.3;

  // Static dais: cream foot, wall-coloured drum, cream edge and three steps
  const base = new StaticGeometryBatcher();
  disc(base, cream, R + 0.08, 0.03, 0.015);
  disc(base, wall, R + 0.05, 0.07, 0.065);
  disc(base, cream, R + 0.06, 0.016, 0.104);
  for (let k = 0; k < 2; k++) {
    base.add(cream, new THREE.BoxGeometry(0.36, 0.1 - k * 0.05, 0.08), { pos: [0, (0.1 - k * 0.05) / 2, R + 0.1 + k * 0.08] });
  }
  base.flushInto(root);

  // Everything above turns
  const rotor = new THREE.Group();
  const top = new StaticGeometryBatcher();
  disc(top, roof, R - 0.03, 0.03, floorY - 0.015);
  disc(top, deep, 0.5, 0.008, floorY + 0.004);
  disc(top, roof, 0.46, 0.01, floorY + 0.006);
  // Centre drum with cream rings and small round windows
  disc(top, wall, 0.17, roofY - floorY, floorY + (roofY - floorY) / 2, 20);
  for (const y of [floorY + 0.03, floorY + 0.5, roofY - 0.04]) disc(top, cream, 0.185, 0.03, y, 20);
  // Canopy: striped awning cone, a wall band with bulbs and a scalloped valance
  const roofH = 0.46;
  stripedCone(top, accent, cream, R + 0.04, 0.08, roofH, roofY + 0.06, 16);
  top.add(wall, new THREE.CylinderGeometry(R + 0.04, R + 0.04, 0.12, 64, 1, true), { pos: [0, roofY, 0] });
  top.add(cream, new THREE.TorusGeometry(R + 0.04, 0.014, 6, 64), { pos: [0, roofY + 0.06, 0], rot: [-Math.PI / 2, 0, 0] });
  top.add(cream, new THREE.TorusGeometry(R + 0.04, 0.012, 6, 64), { pos: [0, roofY - 0.06, 0], rot: [-Math.PI / 2, 0, 0] });
  for (let k = 0; k < 20; k++) {
    const a = (k + 0.5) * Math.PI / 10;
    top.add(light, new THREE.SphereGeometry(0.02, 8, 6), { pos: [Math.cos(a) * (R + 0.05), roofY, Math.sin(a) * (R + 0.05)] });
  }
  valance(top, accent, cream, R + 0.035, roofY - 0.065, 32, 0.055);
  // Crown: a small drum, a cream cone and a light
  const crownY = roofY + 0.06 + roofH;
  disc(top, wall, 0.09, 0.08, crownY + 0.03, 16);
  disc(top, cream, 0.1, 0.02, crownY + 0.075, 16);
  top.add(accent, new THREE.ConeGeometry(0.07, 0.14, 16), { pos: [0, crownY + 0.155, 0] });
  top.add(light, new THREE.SphereGeometry(0.035, 12, 10), { pos: [0, crownY + 0.26, 0] });

  // Horses on cream poles, rising and falling in turn
  const horses: THREE.Group[] = [];
  const ringR = 0.66, horseY = 0.54;
  const coats = [CREAM, style.wall, CREAM, style.accent];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const dx = Math.cos(a), dz = Math.sin(a);
    top.add(cream, new THREE.CylinderGeometry(0.014, 0.014, roofY - 0.06 - floorY, 8), {
      pos: [dx * ringR, (floorY + roofY - 0.06) / 2, dz * ringR]
    });
    const horse = buildHorse(coats[(i + seed) % coats.length], deep, accent);
    horse.position.set(dx * ringR, horseY, dz * ringR);
    horse.scale.setScalar(1.3);
    horse.rotation.y = Math.atan2(-dx, -dz);
    rotor.add(horse);
    horses.push(horse);
    addSeat(root, { object: horse, local: new THREE.Vector3(0, 0.07, 0), face: new THREE.Vector3(1, 0, 0), pose: 'ride' });
  }
  // Inner ring: four little stucco seats, the back behind the rider
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * Math.PI / 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const fx = -dz, fz = dx; // the rider faces along the turn
    const yaw = Math.atan2(fx, fz);
    const x = dx * 0.34, z = dz * 0.34;
    top.add(wall, new THREE.BoxGeometry(0.15, 0.06, 0.15), { pos: [x, floorY + 0.03, z], rot: [0, yaw, 0] });
    top.add(cream, new THREE.BoxGeometry(0.16, 0.015, 0.16), { pos: [x, floorY + 0.067, z], rot: [0, yaw, 0] });
    top.add(accent, new THREE.BoxGeometry(0.15, 0.15, 0.03), { pos: [x - fx * 0.07, floorY + 0.14, z - fz * 0.07], rot: [0, yaw, 0] });
    addSeat(root, {
      object: rotor, local: new THREE.Vector3(dx * 0.34, floorY + 0.06, dz * 0.34),
      face: new THREE.Vector3(-dz, 0, dx), pose: 'ride'
    });
  }
  top.flushInto(rotor);
  root.add(rotor);

  root.userData.nightLightOffset = new THREE.Vector3(0, roofY - 0.2, 0);
  root.userData.nightLightColor = 0xffd9a8;

  root.userData.animateRide = (elapsed: number) => {
    rotor.rotation.y = -elapsed * 0.28 - seed % 12;
    horses.forEach((horse, i) => {
      const t = elapsed * 1.5 + i * Math.PI / 2;
      horse.position.y = horseY + Math.sin(t) * 0.055;
      horse.rotation.z = Math.cos(t) * 0.07;
    });
  };
  root.userData.animateRide(0);
  return root;
}

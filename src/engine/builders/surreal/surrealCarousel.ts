import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { buildHorse } from '../parkBuilders';
import {
  MYSTIC_STYLES, beam, calmGlow, cylinder, mysticGold, ribbedShaft, satin, setMotion, stoneOf, veilMaterial
} from './mysticKit';

/*
 * Surreal-Test redesign of the Karussell (`park_carousel`, 2×2):
 * "Sternenkarussell". Still plainly a carousel (a turning floor, a canopy,
 * horses rising and falling on gold poles, a ring of bulbs under the rim), but
 * in the Portalbahn's language: a smooth satin canopy with fine gold ridges,
 * a ribbed centre column like the Spire-Turm, pearl horses with gold saddles,
 * gold crescent seats, calm lights that deepen at night and, on the crown, a
 * small upright portal with a shimmering veil and a light floating above it.
 * Same size, seats and motion as the original.
 */

const PEARL = 0xfbf3e6;

export function buildSurrealCarousel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const style = MYSTIC_STYLES[seed % MYSTIC_STYLES.length];
  const stone = stoneOf(style.stone), rib = stoneOf(style.rib), band = stoneOf(style.accent);
  const roof = satin(style.accent), trim = satin(style.rib);
  const gold = mysticGold(), light = calmGlow(style.glow);
  const R = 0.9, floorY = 0.14, roofY = 1.36;

  // Static stone dais with a gold edge and small lights around its foot
  const base = new StaticGeometryBatcher();
  cylinder(base, stone, R + 0.05, R + 0.07, 0.06, [0, 0.03, 0], 48);
  cylinder(base, rib, R - 0.01, R, 0.05, [0, 0.085, 0], 48);
  base.add(gold, new THREE.TorusGeometry(R + 0.055, 0.007, 4, 64), { pos: [0, 0.06, 0], rot: [-Math.PI / 2, 0, 0] });
  for (let k = 0; k < 16; k++) {
    const a = (k + 0.5) * Math.PI / 8;
    base.add(light, new THREE.SphereGeometry(0.016, 8, 6), { pos: [Math.cos(a) * (R + 0.08), 0.03, Math.sin(a) * (R + 0.08)] });
  }
  base.flushInto(root);

  // Everything above turns
  const rotor = new THREE.Group();
  const top = new StaticGeometryBatcher();
  cylinder(top, rib, R - 0.04, R - 0.04, 0.03, [0, floorY - 0.015, 0], 48);
  for (const r of [R - 0.06, 0.46, 0.22]) {
    top.add(gold, new THREE.TorusGeometry(r, 0.006, 4, 56), { pos: [0, floorY + 0.002, 0], rot: [-Math.PI / 2, 0, 0] });
  }
  // Ribbed centre column, a gold collar and lights just under the canopy
  cylinder(top, stone, 0.17, 0.19, 0.05, [0, floorY + 0.025, 0], 16);
  ribbedShaft(top, stone, rib, 0, 0, floorY + 0.05, roofY - floorY - 0.05, 0.11, 0.08, 16);
  top.add(gold, new THREE.TorusGeometry(0.13, 0.012, 6, 24), { pos: [0, roofY - 0.06, 0], rot: [-Math.PI / 2, 0, 0] });
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    top.add(light, new THREE.SphereGeometry(0.018, 8, 6), { pos: [Math.cos(a) * 0.15, roofY - 0.13, Math.sin(a) * 0.15] });
  }

  // Canopy: a smooth satin cone with twelve fine gold ridges
  const roofH = 0.52;
  top.add(roof, new THREE.CylinderGeometry(0.07, R + 0.02, roofH, 48, 1, true), { pos: [0, roofY + roofH / 2, 0] });
  cylinder(top, band, R + 0.02, R + 0.02, 0.02, [0, roofY + 0.005, 0], 48);
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6;
    beam(top, gold, new THREE.Vector3(Math.cos(a) * (R + 0.025), roofY + 0.01, Math.sin(a) * (R + 0.025)),
      new THREE.Vector3(Math.cos(a) * 0.075, roofY + roofH - 0.005, Math.sin(a) * 0.075), 0.007, 4);
  }
  // A broad stone band under the rim with a gold edge and a ring of bulbs
  top.add(trim, new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.1, 64, 1, true), { pos: [0, roofY - 0.04, 0] });
  top.add(gold, new THREE.TorusGeometry(R + 0.032, 0.009, 5, 64), { pos: [0, roofY + 0.01, 0], rot: [-Math.PI / 2, 0, 0] });
  top.add(gold, new THREE.TorusGeometry(R + 0.032, 0.007, 5, 64), { pos: [0, roofY - 0.09, 0], rot: [-Math.PI / 2, 0, 0] });
  for (let k = 0; k < 24; k++) {
    const a = (k + 0.5) * Math.PI / 12;
    top.add(light, new THREE.SphereGeometry(0.02, 8, 6), { pos: [Math.cos(a) * (R + 0.045), roofY - 0.04, Math.sin(a) * (R + 0.045)] });
    // Small gold drops hanging from the band
    top.add(gold, new THREE.ConeGeometry(0.012, 0.04, 4), {
      pos: [Math.cos(a) * (R + 0.03), roofY - 0.11, Math.sin(a) * (R + 0.03)], rot: [Math.PI, 0, 0]
    });
  }
  // Crown: a gold collar, a small upright portal and a light floating above it
  const crownY = roofY + roofH;
  cylinder(top, gold, 0.06, 0.08, 0.05, [0, crownY + 0.01, 0], 12);
  const portalR = 0.1, portalY = crownY + 0.05 + portalR + 0.02;
  top.add(rib, new THREE.TorusGeometry(portalR, 0.02, 8, 32), { pos: [0, portalY, 0], scale: [1, 1, 0.5] });
  top.add(gold, new THREE.TorusGeometry(portalR + 0.02, 0.006, 5, 32), { pos: [0, portalY, 0] });
  top.add(light, new THREE.TorusGeometry(portalR - 0.016, 0.006, 5, 32), { pos: [0, portalY, 0] });
  top.add(light, new THREE.SphereGeometry(0.03, 12, 10), { pos: [0, portalY + portalR + 0.08, 0] });

  // Pearl horses on gold poles, rising and falling in turn
  const horses: THREE.Group[] = [];
  const ringR = 0.66, horseY = 0.54;
  const mane = satin(style.accent);
  const coats = [PEARL, style.glass, PEARL, style.rib];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const dx = Math.cos(a), dz = Math.sin(a);
    beam(top, gold, new THREE.Vector3(dx * ringR, floorY, dz * ringR), new THREE.Vector3(dx * ringR, roofY - 0.1, dz * ringR), 0.011, 8);
    top.add(gold, new THREE.SphereGeometry(0.018, 8, 6), { pos: [dx * ringR, roofY - 0.1, dz * ringR] });
    const horse = buildHorse(coats[(i + seed) % coats.length], gold, mane);
    horse.position.set(dx * ringR, horseY, dz * ringR);
    horse.scale.setScalar(1.3);
    horse.rotation.y = Math.atan2(-dx, -dz);
    rotor.add(horse);
    horses.push(horse);
    addSeat(root, { object: horse, local: new THREE.Vector3(0, 0.07, 0), face: new THREE.Vector3(1, 0, 0), pose: 'ride' });
  }
  // Inner ring: four gold crescents to sit in, a small light above each
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * Math.PI / 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const yaw = Math.atan2(-dx, -dz);
    top.add(gold, new THREE.TorusGeometry(0.1, 0.04, 10, 20, Math.PI * 1.15), {
      pos: [dx * 0.34, floorY + 0.14, dz * 0.34], rot: [0, yaw, Math.PI * 0.93]
    });
    top.add(light, new THREE.SphereGeometry(0.018, 8, 6), { pos: [dx * 0.34, floorY + 0.27, dz * 0.34] });
    addSeat(root, {
      object: rotor, local: new THREE.Vector3(dx * 0.34, floorY + 0.06, dz * 0.34),
      face: new THREE.Vector3(-dz, 0, dx), pose: 'ride'
    });
  }
  top.flushInto(rotor);
  const veil = new THREE.Mesh(new THREE.CircleGeometry(portalR - 0.02, 32), veilMaterial(style.glow));
  veil.position.y = portalY;
  veil.renderOrder = 3;
  veil.userData.noAO = true;
  rotor.add(veil);
  root.add(rotor);

  root.userData.nightLightOffset = new THREE.Vector3(0, roofY - 0.2, 0);
  root.userData.nightLightColor = style.glow;

  setMotion(root, elapsed => {
    rotor.rotation.y = -elapsed * 0.28 - seed % 12;
    horses.forEach((horse, i) => {
      const t = elapsed * 1.5 + i * Math.PI / 2;
      horse.position.y = horseY + Math.sin(t) * 0.055;
      horse.rotation.z = Math.cos(t) * 0.07;
    });
  });
  return root;
}

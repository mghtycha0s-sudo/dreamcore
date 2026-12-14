import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { rideCycle } from '../flatRideBuilders';
import {
  MYSTIC_STYLES, beam, calmGlow, cylinder, mysticGold, pearlOrb, ribbedObelisk, ribbedShaft, satin, setMotion, stoneOf
} from './mysticKit';

/*
 * Surreal-Test redesign of the Kettenkarussell (`park_swing_ride`, 2×2):
 * "Schwebeschaukel". A ribbed tower like the Spire-Turm rises from a stone
 * dais; its crown is a flat Portalbahn portal (stone band, gold rim, an inner
 * ring of light) under a smooth satin canopy with gold ridges and a light
 * floating over the top. Riders sit in small glass orbs on fine gold chains
 * that fly out as the crown turns and climbs. Ribbed obelisks in the corners.
 * Same ride cycle, seats and boarding as the original.
 */

export function buildSurrealSwingRide(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const style = MYSTIC_STYLES[seed % MYSTIC_STYLES.length];
  const stone = stoneOf(style.stone), rib = stoneOf(style.rib);
  const roof = satin(style.accent);
  const gold = mysticGold(), light = calmGlow(style.glow);
  const count = 10, attach = 0.52, chain = 0.98, restY = 1.28, lift = 0.27, maxTilt = 0.42;

  // Stone dais, a gold inlay, small lights and the ribbed tower
  const base = new StaticGeometryBatcher();
  cylinder(base, stone, 0.8, 0.84, 0.06, [0, 0.03, 0], 48);
  cylinder(base, rib, 0.77, 0.8, 0.025, [0, 0.07, 0], 48);
  base.add(gold, new THREE.TorusGeometry(0.6, 0.007, 4, 56), { pos: [0, 0.084, 0], rot: [-Math.PI / 2, 0, 0] });
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    base.add(light, new THREE.SphereGeometry(0.018, 8, 6), { pos: [Math.cos(a) * 0.71, 0.092, Math.sin(a) * 0.71] });
  }
  cylinder(base, stone, 0.26, 0.32, 0.14, [0, 0.15, 0], 16);
  base.add(gold, new THREE.TorusGeometry(0.265, 0.013, 5, 28), { pos: [0, 0.22, 0], rot: [-Math.PI / 2, 0, 0] });
  ribbedShaft(base, stone, rib, 0, 0, 0.22, 1.28, 0.15, 0.32, 16);
  for (const x of [-0.84, 0.84]) {
    for (const z of [-0.84, 0.84]) {
      cylinder(base, stone, 0.06, 0.07, 0.05, [x, 0.025, z], 4);
      ribbedObelisk(base, style, x, z, 0.05, 0.42, 0.032);
    }
  }
  base.flushInto(root);

  // The crown: a flat portal ring under a satin canopy; it turns and climbs
  const crown = new THREE.Group();
  const top = new StaticGeometryBatcher();
  cylinder(top, stone, 0.19, 0.19, 0.14, [0, -0.02, 0], 16);
  top.add(gold, new THREE.TorusGeometry(0.192, 0.012, 5, 28), { pos: [0, 0.05, 0], rot: [-Math.PI / 2, 0, 0] });
  const ringR = attach + 0.07;
  top.add(satin(style.deep), new THREE.TorusGeometry(ringR, 0.07, 10, 48), { pos: [0, 0.03, 0], rot: [-Math.PI / 2, 0, 0], scale: [1, 1, 0.55] });
  top.add(gold, new THREE.TorusGeometry(ringR + 0.07, 0.011, 5, 48), { pos: [0, 0.03, 0], rot: [-Math.PI / 2, 0, 0] });
  top.add(light, new THREE.TorusGeometry(ringR - 0.065, 0.011, 5, 48), { pos: [0, 0.03, 0], rot: [-Math.PI / 2, 0, 0] });
  const roofH = 0.27;
  top.add(roof, new THREE.CylinderGeometry(0.06, ringR + 0.03, roofH, 40, 1, true), { pos: [0, 0.05 + roofH / 2, 0] });
  for (let i = 0; i < count; i++) {
    const a = i * Math.PI * 2 / count;
    const dx = Math.cos(a), dz = Math.sin(a);
    beam(top, gold, new THREE.Vector3(dx * (ringR + 0.03), 0.05, dz * (ringR + 0.03)),
      new THREE.Vector3(dx * 0.065, 0.05 + roofH, dz * 0.065), 0.006, 4);
    beam(top, gold, new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(dx * attach, 0.01, dz * attach), 0.014, 5);
    const mid = a + Math.PI / count;
    top.add(light, new THREE.SphereGeometry(0.02, 8, 6), {
      pos: [Math.cos(mid) * (ringR + 0.085), 0.03, Math.sin(mid) * (ringR + 0.085)]
    });
  }
  cylinder(top, gold, 0.045, 0.07, 0.05, [0, 0.05 + roofH + 0.02, 0], 12);
  top.add(gold, new THREE.ConeGeometry(0.025, 0.08, 4), { pos: [0, 0.05 + roofH + 0.085, 0] });
  top.add(light, new THREE.SphereGeometry(0.04, 12, 10), { pos: [0, 0.05 + roofH + 0.2, 0] });
  top.flushInto(crown);
  root.add(crown);

  // Glass orb seats on gold chains, hinged at the rim: local +x points out, +z ahead
  const orbR = 0.105, orbY = -chain + 0.07;
  const swings = Array.from({ length: count }, (_, i) => {
    const a = i * Math.PI * 2 / count;
    const arm = new THREE.Group();
    arm.position.set(Math.cos(a) * attach, 0, Math.sin(a) * attach);
    arm.rotation.y = -a;
    const swing = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    for (const side of [-1, 1]) {
      beam(parts, gold, new THREE.Vector3(side * 0.02, 0, 0), new THREE.Vector3(side * orbR * 0.9, orbY + orbR * 0.2, 0), 0.007, 4);
    }
    const cap = pearlOrb(parts, style.glass, orbR, orbY);
    parts.add(light, new THREE.SphereGeometry(0.012, 8, 6), { pos: [0, orbY - orbR - 0.012, 0] });
    parts.flushInto(swing);
    swing.add(cap);
    arm.add(swing);
    crown.add(arm);
    return swing;
  });

  root.userData.nightLightOffset = new THREE.Vector3(0, restY, 0);
  root.userData.nightLightColor = style.glow;

  const ride = rideCycle(seed, 3.5, 12, 4);
  setMotion(root, elapsed => {
    const { speed, travel } = ride.at(elapsed);
    crown.position.y = restY + lift * THREE.MathUtils.smoothstep(speed, 0, 0.8);
    crown.rotation.y = -travel * 1.1 - seed % 12;
    swings.forEach((swing, i) => {
      swing.rotation.z = speed * speed * (maxTilt + Math.sin(travel * 1.7 + i * Math.PI * 0.4) * 0.035);
    });
  });
  root.userData.animateRide(0);

  for (const swing of swings) {
    addSeat(root, {
      object: swing, local: new THREE.Vector3(0, -chain + 0.012, 0), face: new THREE.Vector3(0, 0, 1),
      pose: 'ride', gate: ride.gate, kind: 'rotor'
    });
  }
  return root;
}

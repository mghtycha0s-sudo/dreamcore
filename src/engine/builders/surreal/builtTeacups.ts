import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { rideCycle } from '../flatRideBuilders';
import { calmGlow } from './mysticKit';
import { BUILT_STYLES, CREAM, disc, pillar, roofTone, stripedCone, stucco, valance } from './builtKit';

/*
 * Surreal-Test Teetassen (`park_teacups`, 2×2), built like the city:
 * "Teehaus-Tassen". A round stucco dais in the house colours with a cream
 * edge, a turning floor, five matte stucco cups with cream rims and a little
 * round pavilion in the middle under a striped awning roof like the shop
 * fronts. Plain lantern pillars at the corners. Replaces the "Mondschalen"
 * (surrealTeacups.ts, kept as it was). Same ride cycle, seats and boarding.
 */

const CUP_COLORS = [0xf3b4a6, 0xf6c7a8, 0xf2bccb, 0xf4d39e, 0xbfcab2];

function cup(paint: THREE.Material, inner: THREE.Material, cream: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const parts = new StaticGeometryBatcher();
  const outer = [[0.001, 0.0], [0.12, 0.0], [0.2, 0.05], [0.245, 0.13], [0.255, 0.2]].map(([r, y]) => new THREE.Vector2(r, y));
  const inside = [[0.24, 0.2], [0.23, 0.14], [0.18, 0.08], [0.001, 0.07]].map(([r, y]) => new THREE.Vector2(r, y));
  parts.add(paint, new THREE.LatheGeometry(outer, 24), {});
  parts.add(inner, new THREE.LatheGeometry(inside, 24), {});
  parts.add(cream, new THREE.TorusGeometry(0.25, 0.014, 6, 32), { pos: [0, 0.202, 0], rot: [-Math.PI / 2, 0, 0] });
  // Foot ring, a bench ring inside and a handle on the side
  parts.add(cream, new THREE.CylinderGeometry(0.13, 0.14, 0.03, 20), { pos: [0, 0.0, 0] });
  parts.add(paint, new THREE.TorusGeometry(0.14, 0.028, 6, 20), { pos: [0, 0.09, 0], rot: [-Math.PI / 2, 0, 0] });
  parts.add(paint, new THREE.TorusGeometry(0.06, 0.018, 6, 12, Math.PI), { pos: [0.255, 0.12, 0], rot: [0, 0, -Math.PI / 2] });
  parts.flushInto(group);
  return group;
}

export function buildBuiltTeacups(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const style = BUILT_STYLES[seed % BUILT_STYLES.length];
  const wall = stucco(style.wall), deep = stucco(style.deep), cream = stucco(CREAM);
  const roof = stucco(roofTone(style.wall)), accent = stucco(style.accent);
  const light = calmGlow(0xfff0d6);
  const count = 5, deckY = 0.13, ringRadius = 0.57;

  // Round dais: a cream foot, a wall-coloured drum and a cream edge
  const base = new StaticGeometryBatcher();
  disc(base, cream, 0.96, 0.03, 0.015);
  disc(base, wall, 0.93, 0.07, 0.065);
  disc(base, cream, 0.945, 0.018, 0.104);
  for (const x of [-0.84, 0.84]) {
    for (const z of [-0.84, 0.84]) {
      pillar(base, style.wall, x, z, 0, 0.42, 0.06);
      base.add(light, new THREE.SphereGeometry(0.035, 10, 8), { pos: [x, 0.47, z] });
    }
  }
  base.flushInto(root);

  // The turning floor in roof tone with a deeper inner ring, and the pavilion
  const floor = new THREE.Group();
  const deck = new StaticGeometryBatcher();
  disc(deck, roof, 0.86, 0.03, deckY - 0.015);
  disc(deck, deep, 0.3, 0.012, deckY + 0.006);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    pillar(deck, style.wall, Math.cos(a) * 0.2, Math.sin(a) * 0.2, deckY, deckY + 0.42, 0.04);
  }
  disc(deck, wall, 0.26, 0.05, deckY + 0.445, 24);
  disc(deck, cream, 0.275, 0.015, deckY + 0.475, 24);
  stripedCone(deck, accent, cream, 0.3, 0.03, 0.2, deckY + 0.48, 12);
  valance(deck, accent, cream, 0.26, deckY + 0.42, 12, 0.035);
  deck.add(cream, new THREE.SphereGeometry(0.03, 10, 8), { pos: [0, deckY + 0.7, 0] });
  deck.add(light, new THREE.SphereGeometry(0.06, 14, 10), { pos: [0, deckY + 0.3, 0] });
  deck.flushInto(floor);
  root.add(floor);

  const inner = stucco(CREAM);
  const cups = Array.from({ length: count }, (_, i) => {
    const a = i * Math.PI * 2 / count;
    const c = cup(stucco(CUP_COLORS[(i + seed) % CUP_COLORS.length]), inner, cream);
    c.position.set(Math.cos(a) * ringRadius, deckY + 0.02, Math.sin(a) * ringRadius);
    floor.add(c);
    return c;
  });

  root.userData.nightLightOffset = new THREE.Vector3(0, deckY + 0.35, 0);
  root.userData.nightLightColor = 0xffd9a8;
  root.userData.nightLightPriority = 0.8;

  const ride = rideCycle(seed, 3, 12, 3.5);
  root.userData.animateRide = (elapsed: number) => {
    const { travel } = ride.at(elapsed);
    floor.rotation.y = -travel * 0.55 - seed % 12;
    cups.forEach((c, i) => {
      c.rotation.y = (i % 2 ? -1 : 1) * travel * (1.1 + ((i * 3) % 5) * 0.14) + i * 1.7 + seed % 7;
    });
  };
  root.userData.animateRide(0);

  for (const c of cups) {
    for (const side of [-1, 1]) {
      addSeat(root, {
        object: c, local: new THREE.Vector3(side * 0.025, 0.115, side * 0.132), face: new THREE.Vector3(0, 0, -side),
        pose: 'ride', gate: ride.gate, kind: 'rotor'
      });
    }
  }
  return root;
}

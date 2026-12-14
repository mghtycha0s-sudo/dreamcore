import * as THREE from 'three';
import { withMaterialShimmer } from '../../shaders/materialShimmer';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { rideCycle } from '../flatRideBuilders';
import {
  MYSTIC_STYLES, beam, cylinder, mysticGlow, mysticGold, ribbedObelisk, ribbedShaft, setMotion, stoneOf
} from './mysticKit';

/*
 * Surreal-Test redesign of the Teetassen (`park_teacups`, 2×2): "Mondschalen".
 * A round stone dais with a ring of small lights, a turning floor inlaid with
 * gold, and five wide pastel bowls that hover a hand's breadth above it and
 * spin like the teacups did. In the middle a crystal floats above a little
 * ribbed pedestal, circled by a tilted gold ring. Ribbed obelisks stand in the
 * corners. Same ride cycle, seats and boarding as the original.
 */

const BOWL_COLORS = [0xf2c4cf, 0xd8c8ef, 0xf6d6b4, 0xc9e2dc, 0xeab8b0];
const bowlCache = new Map<number, THREE.MeshPhysicalMaterial>();

function bowlMaterial(color: number): THREE.MeshPhysicalMaterial {
  let m = bowlCache.get(color);
  if (!m) {
    m = withMaterialShimmer(new THREE.MeshPhysicalMaterial({
      color, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2, sheen: 0.6, sheenColor: 0xffffff,
      side: THREE.DoubleSide
    }), 'ceramic');
    bowlCache.set(color, m);
  }
  return m;
}

/** A wide, shallow bowl the size of a teacup; riders sit at local y≈0.115. */
function bowl(paint: THREE.Material, light: THREE.Material): THREE.Group {
  const cup = new THREE.Group();
  const parts = new StaticGeometryBatcher();
  const gold = mysticGold();
  const profile = [
    [0.001, 0.03], [0.1, 0.03], [0.19, 0.075], [0.245, 0.15], [0.258, 0.2],
    [0.24, 0.202], [0.225, 0.155], [0.17, 0.095], [0.1, 0.068], [0.001, 0.068]
  ].map(([r, y]) => new THREE.Vector2(r, y));
  parts.add(paint, new THREE.LatheGeometry(profile, 24), {});
  parts.add(gold, new THREE.TorusGeometry(0.25, 0.009, 6, 36), { pos: [0, 0.201, 0], rot: [-Math.PI / 2, 0, 0] });
  parts.add(gold, new THREE.TorusGeometry(0.205, 0.006, 5, 32), { pos: [0, 0.12, 0], rot: [-Math.PI / 2, 0, 0] });
  // Bench ring, a small gold finial below and a soft light under the bowl
  parts.add(paint, new THREE.TorusGeometry(0.14, 0.024, 6, 24), { pos: [0, 0.085, 0], rot: [-Math.PI / 2, 0, 0] });
  parts.add(gold, new THREE.ConeGeometry(0.035, 0.06, 10), { pos: [0, 0.0, 0], rot: [Math.PI, 0, 0] });
  parts.add(light, new THREE.SphereGeometry(0.018, 8, 6), { pos: [0, -0.04, 0] });
  parts.flushInto(cup);
  return cup;
}

export function buildSurrealTeacups(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const style = MYSTIC_STYLES[seed % MYSTIC_STYLES.length];
  const stone = stoneOf(style.stone), rib = stoneOf(style.rib), accent = stoneOf(style.accent);
  const gold = mysticGold(), light = mysticGlow(style.glow);
  const count = 5, deckY = 0.13, ringRadius = 0.57, hover = 0.06;

  // Stone dais with a gold edge and a ring of small lights
  const base = new StaticGeometryBatcher();
  cylinder(base, stone, 0.93, 0.96, 0.07, [0, 0.035, 0], 48);
  cylinder(base, accent, 0.91, 0.93, 0.03, [0, 0.08, 0], 48);
  base.add(gold, new THREE.TorusGeometry(0.925, 0.008, 5, 64), { pos: [0, 0.095, 0], rot: [-Math.PI / 2, 0, 0] });
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    base.add(light, new THREE.SphereGeometry(0.018, 8, 6), { pos: [Math.cos(a) * 0.89, 0.1, Math.sin(a) * 0.89] });
  }
  for (const x of [-0.84, 0.84]) {
    for (const z of [-0.84, 0.84]) {
      cylinder(base, stone, 0.06, 0.07, 0.05, [x, 0.025, z], 4);
      ribbedObelisk(base, style, x, z, 0.05, 0.42, 0.032);
    }
  }
  base.flushInto(root);

  // Turning floor: pale stone with gold rings and five gold rays between the bowls
  const floor = new THREE.Group();
  const deck = new StaticGeometryBatcher();
  cylinder(deck, rib, 0.85, 0.86, 0.04, [0, deckY - 0.02, 0], 48);
  for (const r of [0.8, 0.34]) {
    deck.add(gold, new THREE.TorusGeometry(r, 0.006, 4, 64), { pos: [0, deckY + 0.002, 0], rot: [-Math.PI / 2, 0, 0] });
  }
  for (let i = 0; i < count; i++) {
    const a = (i + 0.5) * Math.PI * 2 / count;
    beam(deck, gold, new THREE.Vector3(Math.cos(a) * 0.34, deckY + 0.003, Math.sin(a) * 0.34),
      new THREE.Vector3(Math.cos(a) * 0.8, deckY + 0.003, Math.sin(a) * 0.8), 0.005, 4);
  }
  // Ribbed pedestal for the crystal
  cylinder(deck, stone, 0.13, 0.15, 0.04, [0, deckY + 0.02, 0], 4);
  const top = ribbedShaft(deck, stone, rib, 0, 0, deckY + 0.04, 0.2, 0.075, 0.25, 4);
  deck.add(gold, new THREE.CylinderGeometry(0.075, 0.06, 0.02, 4), { pos: [0, top + 0.01, 0], rot: [0, Math.PI / 4, 0] });
  deck.flushInto(floor);
  root.add(floor);

  // The floating crystal and its tilted gold ring (they do not turn with the floor)
  const crystalY = top + 0.2;
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), mysticGlow(style.glow));
  crystal.scale.set(1, 1.5, 1);
  crystal.position.y = crystalY;
  crystal.castShadow = true;
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.007, 5, 40), gold);
  halo.position.y = crystalY;
  root.add(crystal, halo);

  const cups = Array.from({ length: count }, (_, i) => {
    const a = i * Math.PI * 2 / count;
    const cup = bowl(bowlMaterial(BOWL_COLORS[(i + seed) % BOWL_COLORS.length]), light);
    cup.position.set(Math.cos(a) * ringRadius, deckY + hover, Math.sin(a) * ringRadius);
    floor.add(cup);
    return cup;
  });

  root.userData.nightLightOffset = new THREE.Vector3(0, crystalY, 0);
  root.userData.nightLightColor = style.glow;
  root.userData.nightLightPriority = 0.8;

  const ride = rideCycle(seed, 3, 12, 3.5);
  setMotion(root, elapsed => {
    const { travel } = ride.at(elapsed);
    floor.rotation.y = -travel * 0.55 - seed % 12;
    cups.forEach((cup, i) => {
      cup.rotation.y = (i % 2 ? -1 : 1) * travel * (1.1 + ((i * 3) % 5) * 0.14) + i * 1.7 + seed % 7;
      // The bowls hover and drift gently up and down
      cup.position.y = deckY + hover + Math.sin(elapsed * 1.1 + i * 1.3) * 0.012;
    });
    crystal.rotation.y = elapsed * 0.4;
    crystal.position.y = crystalY + Math.sin(elapsed * 0.9) * 0.02;
    halo.rotation.set(Math.PI / 2 + 0.45 * Math.sin(elapsed * 0.3), elapsed * 0.5, 0);
  });

  for (const cup of cups) {
    for (const side of [-1, 1]) {
      addSeat(root, {
        object: cup, local: new THREE.Vector3(side * 0.025, 0.115, side * 0.132), face: new THREE.Vector3(0, 0, -side),
        pose: 'ride', gate: ride.gate, kind: 'rotor'
      });
    }
  }
  return root;
}

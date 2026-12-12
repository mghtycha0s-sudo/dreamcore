import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher, dreamFxUniforms } from '../buildingBuilders';
import {
  MYSTIC_STYLES, beam, box, cylinder, mysticGlow, mysticGold, pearlOrb, ribbedObelisk, ribbedShaft, satin, setMotion, stoneOf
} from './mysticKit';

/*
 * Surreal-Test redesign of the Riesenrad (`park_ferris_wheel`, 3×2) and the
 * Großes Riesenrad (`park_ferris_wheel_large`, 4×3): "Mondrad". A slow wheel
 * of pastel stone and fine gold, held between two ribbed towers in the style of
 * the Spire-Turm, a softly breathing moon at its hub, glass orbs as cabins with
 * the riders visible inside, and small ribbed obelisks at the corners of a
 * stepped stone dais. Same size, axis and seats as the original wheel.
 */

const moonCache = new Map<number, THREE.MeshStandardMaterial>();

function moonMaterial(color: number): THREE.MeshStandardMaterial {
  let m = moonCache.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: 0xfffaf2, emissive: color, emissiveIntensity: 1.1, roughness: 0.25 });
    moonCache.set(color, m);
  }
  return m;
}

function buildMoonWheel(seed: number, big: boolean): THREE.Group {
  const root = new THREE.Group();
  const style = MYSTIC_STYLES[seed % MYSTIC_STYLES.length];
  const stone = stoneOf(style.stone), rib = stoneOf(style.rib), accent = stoneOf(style.accent);
  const gold = mysticGold(), light = mysticGlow(style.glow), rimMat = satin(style.deep);
  // Same proportions as the original wheel, so it fills the same plot
  const radius = big ? 1.72 : 1.12;
  const count = big ? 16 : 10;
  const gap = big ? 0.2 : 0.16;
  const centerY = radius + (big ? 0.56 : 0.5);
  const halfW = big ? 1.88 : 1.38, halfD = big ? 1.32 : 0.86;
  const deckH = 0.16; // was 0.12: a weightier dais

  // Stepped dais with a gold inlay line and a stair to the boarding stage
  const base = new StaticGeometryBatcher();
  box(base, stone, [halfW * 2, 0.06, halfD * 2], [0, 0.03, 0]);
  box(base, rib, [halfW * 2 - 0.16, deckH - 0.06, halfD * 2 - 0.16], [0, 0.06 + (deckH - 0.06) / 2, 0]);
  box(base, gold, [halfW * 2 - 0.3, 0.006, 0.02], [0, deckH + 0.003, halfD - 0.22]);
  box(base, gold, [halfW * 2 - 0.3, 0.006, 0.02], [0, deckH + 0.003, -halfD + 0.22]);
  const stageW = big ? 0.9 : 0.66;
  for (let k = 0; k < 2; k++) {
    box(base, stone, [stageW, deckH * (2 - k) / 3, 0.1], [0, deckH * (2 - k) / 6, halfD + 0.02 + k * 0.1 - 0.1]);
  }
  // Two ribbed towers hold the axle, one in front of and one behind the wheel
  const towerR = big ? 0.12 : 0.1; // was 0.085 / 0.07
  const towerTop = centerY + (big ? 0.42 : 0.32);
  for (const side of [-1, 1]) {
    const z = side * (gap + towerR * 1.14 + 0.08);
    cylinder(base, stone, towerR * 1.9, towerR * 2.3, 0.08, [0, deckH + 0.04, z], 4);
    const top = ribbedShaft(base, stone, rib, 0, z, deckH + 0.08, towerTop - deckH - 0.08, towerR, 0.3, 4);
    base.add(gold, new THREE.ConeGeometry(towerR * 1.1, towerR * 3.2, 4), {
      pos: [0, top + towerR * 1.6, z], rot: [0, Math.PI / 4, 0]
    });
    base.add(light, new THREE.SphereGeometry(towerR * 0.6, 10, 8), { pos: [0, top + towerR * 3.6, z] });
    // Gold collar where the axle meets the tower
    const collar = new THREE.TorusGeometry(towerR * 1.4, 0.02, 6, 20);
    base.add(gold, collar, { pos: [0, centerY, z] });
  }
  const axle = new THREE.CylinderGeometry(0.05, 0.05, (gap + towerR * 1.14 + 0.08) * 2, 12);
  axle.rotateX(Math.PI / 2);
  base.add(gold, axle, { pos: [0, centerY, 0] });
  // Small ribbed obelisks at the dais corners instead of lamp posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      ribbedObelisk(base, style, sx * (halfW - 0.14), sz * (halfD - 0.14), deckH, big ? 0.42 : 0.34, 0.035);
    }
  }
  base.flushInto(root);

  // The wheel: two stone rims with a thin gold ring inside, gold spokes and ties,
  // a ring of small lights and an inner gold circle around the moon
  const rotor = new THREE.Group();
  rotor.position.y = centerY;
  const wheel = new StaticGeometryBatcher();
  const tube = big ? 0.04 : 0.032;
  const at = (a: number, r: number, z: number) => new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z);
  for (const z of [-gap, gap]) {
    // A broad, flat stone band rather than a thin tube, with gold edges
    // Broad rim in the deeper satin tone (was tube × 1.7 in pale stucco)
    wheel.add(rimMat, new THREE.TorusGeometry(radius, tube * 2.6, 10, 96), { pos: [0, 0, z], scale: [1, 1, 0.42] });
    wheel.add(gold, new THREE.TorusGeometry(radius + tube * 2.6, tube * 0.35, 5, 96), { pos: [0, 0, z] });
    wheel.add(gold, new THREE.TorusGeometry(radius * 0.88, tube * 0.42, 5, 80), { pos: [0, 0, z] });
    wheel.add(accent, new THREE.TorusGeometry(radius * 0.42, tube * 1.4, 6, 48), { pos: [0, 0, z], scale: [1, 1, 0.45] });
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count;
      beam(wheel, gold, at(a, big ? 0.2 : 0.15, z * 0.5), at(a, radius, z), 0.017, 6);
      wheel.add(light, new THREE.SphereGeometry(big ? 0.028 : 0.024, 8, 6), {
        pos: at(a + Math.PI / count, radius * 0.9, z * 1.04).toArray()
      });
    }
  }
  for (let i = 0; i < count; i++) {
    const a = i * Math.PI * 2 / count;
    beam(wheel, gold, at(a, radius, -gap), at(a, radius, gap), 0.014, 5);
  }
  wheel.flushInto(rotor);
  // The moon at the hub, in a gold ring
  const moonMat = moonMaterial(style.glow);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.23 : 0.17, 24, 16), moonMat);
  moon.castShadow = true;
  rotor.add(moon);
  root.add(rotor);

  // Glass orb cabins hanging level from a gold pin; the riders stand inside
  const cabinH = big ? 0.2 : 0.17;
  const orbR = cabinH / 2 + 0.03;
  const orbY = -0.09 - cabinH / 2;
  const pods = Array.from({ length: count }, (_, i) => {
    const pod = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const pin = new THREE.CylinderGeometry(0.011, 0.011, gap * 2, 8);
    pin.rotateX(Math.PI / 2);
    parts.add(gold, pin, {});
    box(parts, gold, [0.018, -(orbY + orbR), 0.018], [0, (orbY + orbR) / 2, 0]);
    const cap = pearlOrb(parts, style.glass, orbR, orbY);
    parts.add(gold, new THREE.CylinderGeometry(orbR * 0.72, orbR * 0.6, 0.02, 16), { pos: [0, -0.09 - cabinH, 0] });
    parts.add(gold, new THREE.ConeGeometry(0.02, 0.05, 8), { pos: [0, -0.09 - cabinH - 0.035, 0], rot: [Math.PI, 0, 0] });
    parts.flushInto(pod);
    pod.add(cap);
    root.add(pod);
    if (big || i % 2 === 0) {
      addSeat(root, {
        object: pod, local: new THREE.Vector3(0, -0.09 - cabinH + 0.012, 0),
        face: new THREE.Vector3(0, 0, 1), pose: 'pod'
      });
    }
    return pod;
  });

  root.userData.nightLightOffset = new THREE.Vector3(0, centerY, 0.3);
  root.userData.nightLightColor = style.glow;
  root.userData.nightLightPriority = 1;

  const speed = big ? 0.08 : 0.11;
  setMotion(root, elapsed => {
    const angle = elapsed * speed + (seed % 16);
    rotor.rotation.z = angle;
    pods.forEach((pod, i) => {
      const a = angle + i * 2 * Math.PI / count;
      pod.position.set(Math.cos(a) * radius, centerY + Math.sin(a) * radius, 0);
      pod.rotation.z = Math.sin(elapsed * 0.7 + i) * 0.035;
    });
    // The moon breathes slowly, a little brighter at night
    moonMat.emissiveIntensity = (0.75 + 0.45 * dreamFxUniforms.uGlow.value) * (0.85 + 0.15 * Math.sin(elapsed * 0.8));
  });
  return root;
}

export function buildSurrealFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildMoonWheel(seed, false);
}

export function buildSurrealGrandFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildMoonWheel(seed, true);
}

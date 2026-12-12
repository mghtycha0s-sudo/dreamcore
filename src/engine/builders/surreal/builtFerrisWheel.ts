import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher, dreamFxUniforms, sharedWindowMaterial } from '../buildingBuilders';
import { calmGlow } from './mysticKit';
import {
  BUILT_STYLES, CREAM, annulus, beam, box, plinth, ribbedTower, roofTone, stucco
} from './builtKit';

/*
 * Surreal-Test Riesenrad (`park_ferris_wheel` 3×2, `park_ferris_wheel_large`
 * 4×3), built like the city: "Bogenrad". Two broad stucco rings in the house
 * colours with round windows that light up at night like the houses' windows,
 * few strong spokes, two square ribbed towers like the Spire-Turm holding the
 * axle, little stucco cabins with a roof slab and open sides, and a house-like
 * plinth with a ticket booth. A soft moon glows at the hub.
 * Replaces the "Mondrad" (surrealFerrisWheel.ts, kept as it was).
 */

function buildArchWheel(seed: number, big: boolean): THREE.Group {
  const root = new THREE.Group();
  const style = BUILT_STYLES[seed % BUILT_STYLES.length];
  const wall = stucco(style.wall), deep = stucco(style.deep), cream = stucco(CREAM);
  const roof = stucco(roofTone(style.wall)), accent = stucco(style.accent);
  const light = calmGlow(0xfff0d6);
  // Same plot, axis and cabin count as the original wheel
  const radius = big ? 1.72 : 1.12;
  const count = big ? 16 : 10;
  const gap = big ? 0.2 : 0.16;
  const centerY = radius + (big ? 0.56 : 0.5);
  const halfW = big ? 1.88 : 1.38, halfD = big ? 1.32 : 0.86;
  const deckH = 0.16;

  // House-like plinth with a stair to the boarding stage and a ticket booth
  const base = new StaticGeometryBatcher();
  plinth(base, style, halfW * 2, halfD * 2, deckH);
  const stageW = big ? 0.9 : 0.7;
  for (let k = 0; k < 2; k++) {
    box(base, cream, [stageW, deckH * (2 - k) / 3, 0.11], [0, deckH * (2 - k) / 6, halfD + 0.055 + k * 0.11]);
  }
  const bx = halfW - 0.32, bz = halfD - 0.3;
  box(base, accent, [0.3, 0.3, 0.26], [bx, deckH + 0.15, bz]);
  box(base, sharedWindowMaterial, [0.16, 0.1, 0.01], [bx, deckH + 0.19, bz + 0.131]);
  box(base, roof, [0.38, 0.04, 0.34], [bx, deckH + 0.32, bz]);
  box(base, cream, [0.4, 0.02, 0.36], [bx, deckH + 0.35, bz]);

  // Two square ribbed towers hold the axle, in front of and behind the wheel
  const towerR = big ? 0.14 : 0.115;
  const towerZ = gap + 0.09 + towerR * 1.12;
  for (const side of [-1, 1]) {
    const z = side * towerZ;
    box(base, cream, [towerR * 3, 0.08, towerR * 3], [0, deckH + 0.04, z]);
    const top = ribbedTower(base, style.wall, 0, z, deckH + 0.08, centerY + 0.25 - deckH - 0.08, towerR, 0.22);
    box(base, roof, [towerR * 1.9, 0.05, towerR * 1.9], [0, top + 0.025, z]);
    base.add(deep, new THREE.ConeGeometry(towerR * 1.05, towerR * 2.4, 4), { pos: [0, top + 0.05 + towerR * 1.2, z], rot: [0, Math.PI / 4, 0] });
  }
  const axle = new THREE.CylinderGeometry(0.06, 0.06, towerZ * 2, 12);
  axle.rotateX(Math.PI / 2);
  base.add(cream, axle, { pos: [0, centerY, 0] });
  // Small ribbed posts with a calm light at the plinth corners
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (halfW - 0.12), z = sz * (halfD - 0.12);
      ribbedTower(base, style.wall, x, z, deckH, 0.3, 0.035, 0.1);
      base.add(light, new THREE.SphereGeometry(0.035, 10, 8), { pos: [x, deckH + 0.36, z] });
    }
  }
  base.flushInto(root);

  // The wheel: two broad stucco rings with round windows, a deeper inner ring,
  // strong square spokes and ties, a cream hub drum
  const rotor = new THREE.Group();
  rotor.position.y = centerY;
  const wheel = new StaticGeometryBatcher();
  const band = big ? 0.14 : 0.11, depth = big ? 0.07 : 0.06;
  const at = (a: number, r: number, z: number) => new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z);
  for (const z of [-gap, gap]) {
    wheel.add(wall, annulus(radius - band / 2, radius + band / 2, depth, 96), { pos: [0, 0, z] });
    wheel.add(cream, annulus(radius + band / 2, radius + band / 2 + 0.025, depth * 1.1, 96), { pos: [0, 0, z] });
    wheel.add(deep, annulus(radius * 0.36, radius * 0.36 + band * 0.55, depth * 0.9, 48), { pos: [0, 0, z] });
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count;
      if (i % 2 === 0) beam(wheel, cream, at(a, 0.16, z * 0.6), at(a, radius - band / 2, z), big ? 0.03 : 0.025);
      // A round window between two cabins on both faces of the ring
      const w = at(a + Math.PI / count, radius, 0);
      for (const f of [-1, 1]) {
        wheel.add(sharedWindowMaterial, new THREE.CircleGeometry(band * 0.24, 16), {
          pos: [w.x, w.y, z + f * (depth / 2 + 0.002)], rot: [0, f > 0 ? 0 : Math.PI, 0]
        });
      }
    }
  }
  for (let i = 0; i < count; i++) {
    const a = i * Math.PI * 2 / count;
    beam(wheel, cream, at(a, radius, -gap), at(a, radius, gap), 0.022);
  }
  const hub = new THREE.CylinderGeometry(0.2, 0.2, gap * 1.6, 24);
  hub.rotateX(Math.PI / 2);
  wheel.add(cream, hub, {});
  wheel.flushInto(rotor);
  const moonMat = new THREE.MeshStandardMaterial({ color: 0xfffaf2, emissive: 0xffe9c8, emissiveIntensity: 0.6, roughness: 0.3 });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.15 : 0.12, 20, 14), moonMat);
  for (const f of [-1, 1]) {
    const m = moon.clone();
    m.position.z = f * gap * 0.8;
    rotor.add(m);
  }
  root.add(rotor);

  // Stucco cabins: floor, four posts, a waist band and a roof slab, open sides
  const cabinH = big ? 0.22 : 0.18;
  const cabinW = big ? 0.24 : 0.2;
  const pods = Array.from({ length: count }, (_, i) => {
    const pod = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = stucco([style.wall, style.accent, CREAM][i % 3]);
    const pin = new THREE.CylinderGeometry(0.016, 0.016, gap * 2, 8);
    pin.rotateX(Math.PI / 2);
    parts.add(cream, pin, {});
    // The hanger is longer than half the ring band, so the cabin hangs clear of the rings
    const hang = band / 2 + 0.05;
    box(parts, cream, [0.025, hang, 0.025], [0, -hang / 2, 0]);
    const top = -hang, floorY = top - cabinH;
    box(parts, roof, [cabinW + 0.04, 0.035, cabinW + 0.04], [0, top - 0.0175, 0]);
    box(parts, deep, [cabinW + 0.05, 0.012, cabinW + 0.05], [0, top - 0.04, 0]);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(parts, paint, [0.022, cabinH, 0.022], [sx * cabinW / 2, floorY + cabinH / 2, sz * cabinW / 2]);
      }
    }
    for (const [w, d, x, z] of [[cabinW, 0.016, 0, cabinW / 2], [cabinW, 0.016, 0, -cabinW / 2], [0.016, cabinW, cabinW / 2, 0], [0.016, cabinW, -cabinW / 2, 0]]) {
      box(parts, paint, [w, cabinH * 0.36, d], [x, floorY + cabinH * 0.18, z]);
    }
    box(parts, paint, [cabinW + 0.02, 0.03, cabinW + 0.02], [0, floorY - 0.015, 0]);
    parts.flushInto(pod);
    root.add(pod);
    if (big || i % 2 === 0) {
      addSeat(root, {
        object: pod, local: new THREE.Vector3(0, floorY + 0.005, 0), face: new THREE.Vector3(0, 0, 1), pose: 'pod'
      });
    }
    return pod;
  });

  root.userData.nightLightOffset = new THREE.Vector3(0, centerY, 0.4);
  root.userData.nightLightColor = 0xffd9a8;
  root.userData.nightLightPriority = 1;

  const speed = big ? 0.08 : 0.11;
  root.userData.animateRide = (elapsed: number) => {
    const angle = elapsed * speed + (seed % 16);
    rotor.rotation.z = angle;
    pods.forEach((pod, i) => {
      const a = angle + i * 2 * Math.PI / count;
      pod.position.set(Math.cos(a) * radius, centerY + Math.sin(a) * radius, 0);
      pod.rotation.z = Math.sin(elapsed * 0.7 + i) * 0.03;
    });
    moonMat.emissiveIntensity = 0.35 + 0.6 * dreamFxUniforms.uGlow.value;
  };
  return root;
}

export function buildBuiltFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildArchWheel(seed, false);
}

export function buildBuiltGrandFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildArchWheel(seed, true);
}

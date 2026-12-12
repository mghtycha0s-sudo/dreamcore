import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher, dreamFxUniforms, sharedWindowMaterial } from '../buildingBuilders';
import { calmGlow } from './mysticKit';
import {
  BUILT_STYLES, CREAM, PEARL_STYLE, beam, box, roofTone, stripedCone, stucco
} from './builtKit';

/*
 * Surreal-Test Riesenrad (`park_ferris_wheel` 3×2, `park_ferris_wheel_large`
 * 4×3): "Lichterrad", between the original wheel and the built rides. The
 * original's light form (slanted A-frames, a slim double rim, fine spokes,
 * a ring of small lights, gondolas swinging freely) in the houses' matte
 * stucco: square legs in the house colours with cream caps, a cream rim, a
 * house-like plinth with stairs and a ticket booth, gondolas with striped
 * awning roofs like the carousel, and a soft glowing moon at the hub.
 * Four looks in the variant cycle (three house families, then pearl).
 * The heavier "Bogenrad" stays in builtFerrisWheel.ts, the "Mondrad" in
 * surrealFerrisWheel.ts.
 */

/** Warm, fairly saturated gondola colours (and one sage) so the cabins stand out from the rim. */
const GONDOLA_COLORS = [0xee9c8c, 0xf2b48e, 0xeca5b8, 0xa9b996, 0xf0c27e, 0xf6e6d4];
const PEARL_GONDOLAS = [0xeab9b2, 0xdcc2a6, 0xf3dcd0, 0xe8c6c2];

/**
 * `fine`: one slim spoke per gondola (the game's version). `bold`: half as many,
 * much thicker square spokes tied by a small ring near the hub, after the
 * Bogenrad (preview page only for now).
 */
export type LightWheelSpokes = 'fine' | 'bold';

function buildLightWheel(seed: number, big: boolean, spokes: LightWheelSpokes = 'fine'): THREE.Group {
  const root = new THREE.Group();
  const styles = [...BUILT_STYLES, PEARL_STYLE];
  const style = styles[seed % styles.length];
  const pearl = style === PEARL_STYLE;
  const wall = stucco(style.wall), deep = stucco(style.deep), cream = stucco(CREAM);
  const roof = stucco(roofTone(style.wall)), accent = stucco(style.accent);
  // Contrast: the outer rim in the variant's deep tone, the inner ring and truss
  // in its accent, fine cream spokes and ties keep the wheel light
  const rim = deep;
  const inner = accent;
  const spoke = stucco(pearl ? 0xfbf5ee : CREAM);
  const light = calmGlow(0xffe6c2);
  // Same plot, axis and cabin count as the original wheel
  const radius = big ? 1.72 : 1.12;
  const count = big ? 16 : 10;
  const gap = big ? 0.2 : 0.16;
  const centerY = radius + (big ? 0.56 : 0.5);
  const halfW = big ? 1.88 : 1.38, halfD = big ? 1.32 : 0.86;
  const deckH = 0.14;

  // No full plinth (it read as a big pale tray): a compact boarding stage
  // under the wheel with steps, a ticket booth beside it, footings for the legs
  const base = new StaticGeometryBatcher();
  const stageW = big ? 1.2 : 0.9;
  const z0 = -(gap + 0.16), z1 = halfD - 0.3;
  const stageD = z1 - z0, stageZ = (z0 + z1) / 2;
  box(base, cream, [stageW + 0.04, 0.04, stageD + 0.04], [0, 0.02, stageZ]);
  box(base, stucco(roofTone(style.wall, 0.25)), [stageW - 0.02, deckH - 0.06, stageD - 0.02], [0, 0.04 + (deckH - 0.06) / 2, stageZ]);
  box(base, cream, [stageW + 0.02, 0.02, stageD + 0.02], [0, deckH - 0.01, stageZ]);
  box(base, roof, [stageW * 0.6, 0.006, stageD * 0.7], [0, deckH + 0.003, stageZ + 0.05]);
  for (let k = 0; k < 2; k++) {
    box(base, cream, [stageW * 0.6, deckH * (2 - k) / 3, 0.1], [0, deckH * (2 - k) / 6, z1 + 0.05 + k * 0.1]);
  }
  const bx = stageW / 2 + 0.32, bz = z1 - 0.05;
  box(base, cream, [0.3, 0.03, 0.28], [bx, 0.015, bz]);
  box(base, accent, [0.24, 0.26, 0.22], [bx, 0.03 + 0.13, bz]);
  box(base, sharedWindowMaterial, [0.12, 0.08, 0.01], [bx, 0.03 + 0.17, bz + 0.111]);
  box(base, cream, [0.28, 0.02, 0.26], [bx, 0.03 + 0.27, bz]);
  stripedCone(base, wall, cream, 0.2, 0.01, 0.12, 0.03 + 0.28, 8, bx, bz);
  for (const sx of [-1, 1]) {
    const lx = sx * (stageW / 2 - 0.04);
    box(base, wall, [0.025, 0.34, 0.025], [lx, deckH + 0.17, z1 - 0.04]);
    base.add(light, new THREE.SphereGeometry(0.032, 10, 8), { pos: [lx, deckH + 0.38, z1 - 0.04] });
  }
  const footY = 0.07;

  // Slanted A-frames of square stucco legs on both sides, cream feet and braces
  const legSpread = radius * 0.62;
  const legR = big ? 0.048 : 0.04;
  for (const side of [-1, 1]) {
    const z = side * (gap + 0.12);
    const footZ = side * (gap + 0.3);
    const hub = new THREE.Vector3(0, centerY, z);
    for (const span of [-1, 1]) {
      const foot = new THREE.Vector3(span * legSpread, footY, footZ);
      beam(base, wall, foot, hub, legR, 4);
      // A small footing in roof tone with a cream cap, like a house plinth
      box(base, roof, [legR * 4.4, footY, legR * 4.4], [foot.x, footY / 2, foot.z]);
      box(base, cream, [legR * 4.6, 0.016, legR * 4.6], [foot.x, footY, foot.z]);
    }
    for (const t of [0.34, 0.62]) {
      const y = footY + (centerY - footY) * t;
      const x = legSpread * (1 - t);
      const zz = footZ + (z - footZ) * t;
      beam(base, cream, new THREE.Vector3(-x, y, zz), new THREE.Vector3(x, y, zz), 0.016, 4);
    }
    // A cream cap where the legs meet the axle
    const cap = new THREE.CylinderGeometry(0.09, 0.09, 0.06, 16);
    cap.rotateX(Math.PI / 2);
    base.add(cream, cap, { pos: [0, centerY, z] });
  }
  const axle = new THREE.CylinderGeometry(0.045, 0.045, (gap + 0.16) * 2, 14);
  axle.rotateX(Math.PI / 2);
  base.add(deep, axle, { pos: [0, centerY, 0] });
  base.flushInto(root);

  // Wheel: two slim rims with an accent inner ring, one clean spoke per
  // gondola from the hub to the rim (no zigzag truss: crossing lines read as
  // a lattice) and a ring of small warm lights along the outer edge
  const rotor = new THREE.Group();
  rotor.position.y = centerY;
  const wheel = new StaticGeometryBatcher();
  const tube = big ? 0.042 : 0.034;
  const segments = count * 2;
  const at = (i: number, r: number, z: number) => {
    const a = i * Math.PI * 2 / segments;
    return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z);
  };
  for (const z of [-gap, gap]) {
    wheel.add(rim, new THREE.TorusGeometry(radius, tube, 8, 96), { pos: [0, 0, z] });
    wheel.add(inner, new THREE.TorusGeometry(radius * 0.86, tube * 0.7, 6, 80), { pos: [0, 0, z] });
    if (spokes === 'bold') wheel.add(inner, new THREE.TorusGeometry(radius * 0.36, tube * 0.85, 8, 48), { pos: [0, 0, z * 0.78] });
    for (let i = 0; i < segments; i++) {
      if (spokes === 'fine' && i % 2 === 0) beam(wheel, spoke, at(i, 0.16, z * 0.45), at(i, radius, z), big ? 0.017 : 0.015);
      if (spokes === 'bold' && i % 4 === 0) beam(wheel, spoke, at(i, 0.15, z * 0.5), at(i, radius, z), big ? 0.036 : 0.03);
      wheel.add(light, new THREE.SphereGeometry(big ? 0.03 : 0.025, 8, 6), { pos: at(i + 0.5, radius + tube * 0.7, z * 1.06).toArray() });
    }
  }
  // One cross tie per gondola, where its pin sits
  for (let i = 0; i < segments; i += 2) beam(wheel, spoke, at(i, radius, -gap), at(i, radius, gap), 0.009);
  // Hub: a cream drum with a deeper ring on each face
  const hub = new THREE.CylinderGeometry(0.15, 0.15, gap * 0.8, 20);
  hub.rotateX(Math.PI / 2);
  wheel.add(cream, hub, {});
  for (const z of [-1, 1]) {
    wheel.add(deep, new THREE.TorusGeometry(0.15, 0.025, 8, 24), { pos: [0, 0, z * gap * 0.4] });
  }
  wheel.flushInto(rotor);
  // The moon at the hub, glowing a little more at night
  const moonMat = new THREE.MeshStandardMaterial({ color: 0xfffaf2, emissive: 0xffe9c8, emissiveIntensity: 0.6, roughness: 0.3 });
  for (const z of [-1, 1]) {
    const moon = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.1 : 0.085, 18, 12), moonMat);
    moon.position.z = z * (gap * 0.4 + 0.03);
    rotor.add(moon);
  }
  root.add(rotor);

  // Gondolas hang level from a pin between the rims: a striped awning roof,
  // slim posts, a waist band in a warm colour, open sides so riders show
  // About 18 % larger than the original's cabins so they read from play height;
  // the roof stays clear of the rim tubes as it passes them
  const cabinR = (big ? 0.13 : 0.1) * 1.18;
  const cabinH = (big ? 0.2 : 0.17) * 1.15;
  const roofR = Math.min(cabinR * 1.15, gap - tube - 0.008);
  const colors = pearl ? PEARL_GONDOLAS : GONDOLA_COLORS;
  const pods = Array.from({ length: count }, (_, i) => {
    const pod = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = stucco(colors[(i + seed) % colors.length]);
    const stripe = paint === cream ? wall : cream;
    const pin = new THREE.CylinderGeometry(0.012, 0.012, gap * 2, 8);
    pin.rotateX(Math.PI / 2);
    parts.add(deep, pin, {});
    box(parts, cream, [0.016, 0.07, 0.016], [0, -0.035, 0]);
    stripedCone(parts, paint, stripe, roofR, 0.012, 0.085, -0.09, 8);
    parts.add(cream, new THREE.CylinderGeometry(roofR * 0.97, roofR * 0.97, 0.014, 16), { pos: [0, -0.092, 0] });
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2;
      box(parts, cream, [0.014, cabinH, 0.014], [Math.cos(a) * cabinR * 0.92, -0.09 - cabinH / 2, Math.sin(a) * cabinR * 0.92]);
    }
    parts.add(paint, new THREE.CylinderGeometry(cabinR, cabinR * 0.92, cabinH * 0.42, 16, 1, true), {
      pos: [0, -0.09 - cabinH + cabinH * 0.21, 0]
    });
    parts.add(paint, new THREE.CylinderGeometry(cabinR * 0.92, cabinR * 0.7, 0.03, 16), { pos: [0, -0.09 - cabinH - 0.012, 0] });
    parts.flushInto(pod);
    root.add(pod);
    if (big || i % 2 === 0) {
      addSeat(root, {
        object: pod, local: new THREE.Vector3(0, -0.09 - cabinH + 0.005, 0), face: new THREE.Vector3(0, 0, 1), pose: 'pod'
      });
    }
    return pod;
  });

  root.userData.nightLightOffset = new THREE.Vector3(0, centerY, 0.4);
  root.userData.nightLightColor = 0xffd9a8;
  root.userData.nightLightPriority = 1;

  const speed = big ? 0.1 : 0.14;
  root.userData.animateRide = (elapsed: number) => {
    const angle = elapsed * speed + (seed % 16);
    rotor.rotation.z = angle;
    pods.forEach((pod, i) => {
      const a = angle + i * 2 * Math.PI / count;
      pod.position.set(Math.cos(a) * radius, centerY + Math.sin(a) * radius, 0);
      pod.rotation.z = Math.sin(elapsed * 0.9 + i) * 0.04;
    });
    moonMat.emissiveIntensity = 0.35 + 0.6 * dreamFxUniforms.uGlow.value;
  };
  root.userData.animateRide(0);
  return root;
}

export function buildLightFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildLightWheel(seed, false);
}

export function buildLightGrandFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildLightWheel(seed, true);
}

/** The Lichterrad with another spoke pattern (preview page only). */
export function buildLightWheelWithSpokes(seed: number, big: boolean, spokes: LightWheelSpokes): THREE.Group {
  return buildLightWheel(seed, big, spokes);
}

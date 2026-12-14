import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher, dreamFxUniforms, sharedWindowMaterial } from '../buildingBuilders';
import { moonPalette } from '../moonHouse';
import { calmGlow } from './mysticKit';
import {
  BUILT_STYLES, CREAM, PEARL_STYLE, annulus, beam, box, nacreMaterial, plinth, ribbedTower, roofTone, stucco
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

// A pale tower and a cooler counter-colour separate the moving rings from the masonry.
const watersideStyles: { wall: number; rim: number; deep: number; accent: number; pearl?: boolean }[] = [
  { wall: 0xf1c3ab, rim: 0x87bcb4, deep: 0x57898b, accent: 0xd78174 },
  { wall: 0xf3ddc2, rim: 0xe59a88, deep: 0xb56667, accent: 0x7ca7a1 },
  { wall: 0xe9c5b7, rim: 0xafa3d0, deep: 0x8075a3, accent: 0xe5b373 },
  { wall: 0xa2b9c9, rim: 0xf1dcbf, deep: 0x6a8b9b, accent: 0xd98d86 },
  // Perlmutt: ivory masonry, a ring with a mother-of-pearl sheen, lilac inner
  // ring and caps, rosé booth and cabins, pale rosé lights in the portholes
  { wall: 0xf7eee6, rim: 0xfdf6f0, deep: 0xc9b6de, accent: 0xeeb6b0, pearl: true }
];

/**
 * Bogenrad colours by seed, like the other Moon buildings (Mondwiege,
 * Mondspirale): the twelve Mondhaus palettes, then Perlmutt. Rings in the
 * house's light roof colour, inner ring, tower caps and every other cabin in
 * its wall colour drawn a little towards the roof colour, towers, plinth, booth and the other cabins in the roof
 * colour softened towards cream. A click moves on by one.
 */
// Perlmutt as on the Mondwiege: rosé mother-of-pearl rings, a lilac pearl
// inner ring and caps, ivory towers, blush cabins and booth
const ARCH_PEARL: typeof watersideStyles[number] = { wall: 0xf8efe8, rim: 0xf0d4df, deep: 0xc8b0d8, accent: 0xf2d9e1, pearl: true };
export function archWheelStyle(seed: number): typeof watersideStyles[number] {
  const count = 13;
  const i = ((Math.trunc(seed) % count) + count) % count;
  if (i === 12) return ARCH_PEARL;
  const p = moonPalette(i);
  // Light like the houses' roofs: no dark accent on the wheel
  const deep = new THREE.Color(p.wall).lerp(new THREE.Color(p.roof), 0.3).getHex();
  return { wall: roofTone(p.roof, 0.45), rim: p.roof, deep, accent: roofTone(p.roof, 0.3) };
}

export function buildWatersideWheel(seed: number, big: boolean): THREE.Group {
  return buildArchWheel(seed, big, watersideStyles[seed % watersideStyles.length]);
}

/**
 * "Ufer-Rad · Leicht" (preview study): the same wheel with lighter towers and
 * inner rings where they were dark (Seeglas, Muschel) and no plinth tray, only
 * a compact boarding stage between the towers.
 */
const watersideLightStyles: typeof watersideStyles = [
  { ...watersideStyles[0], deep: 0x92bdb9 },
  watersideStyles[1],
  watersideStyles[2],
  { ...watersideStyles[3], wall: 0xd6e3e8, deep: 0xa6c4ce },
  watersideStyles[4]
];

/** "Bogenrad · Leicht" (preview study): Bogenrad colours, compact stage instead of the plinth. */
export function buildArchLightWheel(seed: number, big: boolean): THREE.Group {
  return buildArchWheel(seed, big, undefined, true);
}

export function buildWatersideLightWheel(seed: number, big: boolean): THREE.Group {
  return buildArchWheel(seed, big, watersideLightStyles[seed % watersideLightStyles.length], true);
}

/** "Ufer-Rad" (study, preview only; the game uses the Bogenrad colours). */
export function buildWatersideFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildWatersideWheel(seed, false);
}

export function buildWatersideGrandFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildWatersideWheel(seed, true);
}

function buildArchWheel(seed: number, big: boolean, waterside?: typeof watersideStyles[number], compact = false): THREE.Group {
  const root = new THREE.Group();
  // Four looks in the variant cycle: the three house families, then pearl
  const styles = [...BUILT_STYLES, PEARL_STYLE];
  const style = waterside ?? styles[seed % styles.length];
  const pearl = style === PEARL_STYLE;
  const rim = waterside?.pearl ? nacreMaterial(waterside.rim) : stucco(waterside?.rim ?? style.wall);
  // Perlmutt: the lilac inner ring and caps shimmer like the rings
  const deep = waterside?.pearl ? nacreMaterial(style.deep) : stucco(style.deep), cream = stucco(CREAM);
  const roof = stucco(roofTone(style.wall)), accent = stucco(style.accent);
  const light = calmGlow(0xfff0d6);
  const porthole = waterside ? calmGlow(waterside.pearl ? 0xffe8e4 : 0xffdfac) : sharedWindowMaterial;
  // Same plot, axis and cabin count as the original wheel
  const radius = big ? 1.72 : 1.12;
  const count = big ? 16 : 10;
  const gap = big ? 0.2 : 0.16;
  const centerY = radius + (big ? 0.56 : 0.5);
  const halfW = big ? 1.88 : 1.38, halfD = big ? 1.32 : 0.86;
  // Compact: the towers stand on footings in the grass instead of on a plinth
  const deckH = compact ? 0 : 0.16;
  const towerR = big ? 0.14 : 0.115;
  const towerZ = gap + 0.09 + towerR * 1.12;

  const base = new StaticGeometryBatcher();
  if (!compact) {
    // House-like plinth with a stair to the boarding stage and a ticket booth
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
  } else {
    // A compact boarding stage between the towers, steps on both sides, lamps
    // at its front corners and the ticket booth on its own slab in front
    const stageW = big ? 1.3 : 0.96, stageD = (towerZ - towerR * 1.6) * 2, stageH = 0.12;
    box(base, cream, [stageW + 0.04, 0.035, stageD + 0.04], [0, 0.0175, 0]);
    box(base, roof, [stageW - 0.02, stageH - 0.055, stageD - 0.02], [0, 0.035 + (stageH - 0.055) / 2, 0]);
    box(base, cream, [stageW + 0.02, 0.02, stageD + 0.02], [0, stageH - 0.01, 0]);
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        box(base, cream, [0.1, stageH * (2 - k) / 3, stageD * 0.7], [sx * (stageW / 2 + 0.05 + k * 0.1), stageH * (2 - k) / 6, 0]);
      }
      const lx = sx * (stageW / 2 - 0.05), lz = stageD / 2 - 0.05;
      ribbedTower(base, style.wall, lx, lz, stageH, 0.3, 0.03, 0.1);
      base.add(light, new THREE.SphereGeometry(0.033, 10, 8), { pos: [lx, stageH + 0.35, lz] });
    }
    const bx = stageW / 2 + 0.38, bz = Math.min(halfD - 0.24, towerZ + 0.24);
    box(base, cream, [0.34, 0.03, 0.3], [bx, 0.015, bz]);
    box(base, accent, [0.28, 0.28, 0.24], [bx, 0.03 + 0.14, bz]);
    box(base, sharedWindowMaterial, [0.15, 0.09, 0.01], [bx, 0.03 + 0.18, bz + 0.121]);
    box(base, roof, [0.36, 0.04, 0.32], [bx, 0.03 + 0.3, bz]);
    box(base, cream, [0.38, 0.02, 0.34], [bx, 0.03 + 0.33, bz]);
  }

  // Two square ribbed towers hold the axle, in front of and behind the wheel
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
  for (const sx of compact ? [] : [-1, 1]) {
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
    wheel.add(rim, annulus(radius - band / 2, radius + band / 2, depth, 96), { pos: [0, 0, z] });
    wheel.add(cream, annulus(radius + band / 2, radius + band / 2 + 0.025, depth * 1.1, 96), { pos: [0, 0, z] });
    wheel.add(deep, annulus(radius * 0.36, radius * 0.36 + band * 0.55, depth * 0.9, 48), { pos: [0, 0, z] });
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count;
      if (i % 2 === 0) beam(wheel, cream, at(a, 0.16, z * 0.6), at(a, radius - band / 2, z), big ? 0.03 : 0.025);
      // A round window between two cabins on both faces of the ring
      const w = at(a + Math.PI / count, radius, 0);
      for (const f of [-1, 1]) {
        wheel.add(porthole, new THREE.CircleGeometry(band * 0.24, 16), {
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
  const paints = waterside ? [accent, deep] : [pearl ? accent : stucco(style.wall), pearl ? deep : accent, cream];
  const pods = Array.from({ length: count }, (_, i) => {
    const pod = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = paints[i % paints.length];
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
  return buildArchWheel(seed, false, archWheelStyle(seed));
}

export function buildBuiltGrandFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildArchWheel(seed, true, archWheelStyle(seed));
}

/** First Bogenrad colours (salmon, peach, pink and a pale pearl stucco); kept for rollback. */
export function ORIGINAL_buildBuiltFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildArchWheel(seed, false);
}

export function ORIGINAL_buildBuiltGrandFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildArchWheel(seed, true);
}

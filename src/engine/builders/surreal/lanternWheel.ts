import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher, dreamFxUniforms, sharedWindowMaterial } from '../buildingBuilders';
import { calmGlow } from './mysticKit';
import { CREAM, annulus, beam, box, nacreMaterial, stripedCone, stucco } from './builtKit';

/*
 * "Laternenrad": the best of the Bogenrad studies. Keeps the Bogenrad's
 * identity (a stucco ring with round windows, few strong spokes, two ribbed
 * towers holding the axle, boxy stucco cabins) and fixes what made it heavy:
 *  - a light ring framed by a cream outer lip and a thin deep inner lip, with
 *    warm lantern windows that glow at night (from the waterside study)
 *  - slim pale towers with ribs in the colour, ending at the axle with a small
 *    pyramid cap; the moon sits on the tower's outer face, not in front of the
 *    wheel
 *  - no plinth tray: a compact boarding stage between the towers, footings, a
 *    ticket booth with a striped roof
 *  - larger cabins with a pyramid roof, in a gentle mix of colours
 * Four looks: Lachs, Pfirsich, Rosa and a soft mother-of-pearl variant.
 * Not used by the game yet; shown in the Riesenrad preview page.
 */

interface LanternStyle {
  tower: number; rib: number; ring: number; edge: number; inner: number;
  cabins: number[]; window: number; pearl?: boolean;
}

export const LANTERN_STYLES: LanternStyle[] = [
  // Lachs: salmon ring with coral lips, sage counter-colour
  { tower: 0xf7e1d4, rib: 0xeea896, ring: 0xf8dccf, edge: 0xe0857a, inner: 0xb7c8a8,
    cabins: [0xee9c8c, 0xb7c8a8, 0xf6e6d4, 0xf0c27e], window: 0xffe2b4 },
  // Pfirsich: peach ring with terracotta lips, blush counter-colour
  { tower: 0xf9e7d6, rib: 0xf0b48e, ring: 0xfae3cf, edge: 0xe39672, inner: 0xeeb0b8,
    cabins: [0xf2b48e, 0xeeb0b8, 0xf6e6d4, 0xa9c2a0], window: 0xffe4b8 },
  // Rosa: pink ring with rose lips, honey counter-colour
  { tower: 0xf8e2e2, rib: 0xeaa6b4, ring: 0xf8dade, edge: 0xd88a9c, inner: 0xf2c58f,
    cabins: [0xeca5b8, 0xf2c58f, 0xf6e6d4, 0xc9b8dc], window: 0xffe6c4 },
  // Perlmutt: ivory and champagne, cabins in pale rosé, lilac, mint and cream
  // Perlmutt: ivory with a nacre sheen on the ring, rosé lips, a lilac inner
  // ring and cabins in clear pale pastels so it reads soft, not grey
  { tower: 0xfcf6f0, rib: 0xecc9c0, ring: 0xfdf6f0, edge: 0xe6b4ae, inner: 0xd8c6ea,
    cabins: [0xf2c2bd, 0xd9c8ec, 0xcfe4d8, 0xf6d5ba], window: 0xffeee8, pearl: true }
];

/** A moon with a mother-of-pearl sheen; its glow follows the night. */
function moonMaterial(pearl: boolean): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: pearl ? 0xfffaf6 : 0xfffaf2, emissive: pearl ? 0xffeef0 : 0xffe9c8, emissiveIntensity: 0.6,
    roughness: 0.25, iridescence: pearl ? 1 : 0.5, iridescenceIOR: 1.45,
    sheen: 1, sheenColor: new THREE.Color(pearl ? 0xf3dcf0 : 0xfff0e0)
  });
}

function buildLanternWheel(seed: number, big: boolean): THREE.Group {
  const root = new THREE.Group();
  const style = LANTERN_STYLES[seed % LANTERN_STYLES.length];
  const tower = stucco(style.tower), rib = stucco(style.rib);
  const ring = style.pearl ? nacreMaterial(style.ring) : stucco(style.ring);
  const edge = stucco(style.edge), inner = stucco(style.inner), cream = stucco(style.pearl ? 0xfdf8f2 : CREAM);
  const lantern = calmGlow(style.window);
  const light = calmGlow(0xfff0d6);

  // Same plot, axis and cabin count as the original wheel
  const radius = big ? 1.72 : 1.12;
  const count = big ? 16 : 10;
  const gap = big ? 0.2 : 0.16;
  const centerY = radius + (big ? 0.56 : 0.5);
  const halfD = big ? 1.32 : 0.86;
  const band = big ? 0.12 : 0.095, depth = big ? 0.065 : 0.055;

  const base = new StaticGeometryBatcher();

  // Two slim pale towers with ribs in the colour, in front of and behind the wheel
  const towerR = big ? 0.105 : 0.085;
  const towerZ = gap + 0.08 + towerR * 1.1;
  const footH = 0.09;
  const towerTop = centerY + 0.12;
  for (const side of [-1, 1]) {
    const z = side * towerZ;
    box(base, rib, [towerR * 3.4, footH, towerR * 3.4], [0, footH / 2, z]);
    box(base, cream, [towerR * 3.6, 0.018, towerR * 3.6], [0, footH, z]);
    const floors = Math.max(3, Math.round((towerTop - footH) / 0.3));
    const fh = (towerTop - footH) / floors;
    for (let i = 0; i < floors; i++) {
      const r = towerR * (1 - 0.2 * i / floors);
      const y = footH + i * fh;
      box(base, tower, [r * 2, fh * 0.88, r * 2], [0, y + fh * 0.44, z]);
      box(base, rib, [r * 2.2, fh * 0.12, r * 2.2], [0, y + fh * 0.94, z]);
    }
    // Pyramid cap with a small lantern on top
    const rTop = towerR * 0.8;
    box(base, cream, [rTop * 2.5, 0.03, rTop * 2.5], [0, towerTop + 0.015, z]);
    base.add(edge, new THREE.ConeGeometry(rTop * 1.6, rTop * 2.6, 4), {
      pos: [0, towerTop + 0.03 + rTop * 1.3, z], rot: [0, Math.PI / 4, 0]
    });
    base.add(light, new THREE.SphereGeometry(0.03, 10, 8), { pos: [0, towerTop + 0.06 + rTop * 2.6, z] });
    // Bearing block and a cream frame for the moon on the tower's outer face
    box(base, cream, [towerR * 2.5, towerR * 2.5, towerR * 2.3], [0, centerY, z]);
    base.add(edge, new THREE.TorusGeometry(big ? 0.15 : 0.12, 0.022, 8, 32), {
      pos: [0, centerY, z + side * (towerR * 1.15 + 0.01)]
    });
  }
  const axle = new THREE.CylinderGeometry(0.055, 0.055, towerZ * 2, 12);
  axle.rotateX(Math.PI / 2);
  base.add(cream, axle, { pos: [0, centerY, 0] });

  // Compact boarding stage between the towers with steps on both sides
  const stageW = big ? 1.3 : 0.96, stageD = (towerZ - towerR * 1.8) * 2, stageH = 0.12;
  box(base, cream, [stageW + 0.04, 0.035, stageD + 0.04], [0, 0.0175, 0]);
  box(base, tower, [stageW - 0.02, stageH - 0.055, stageD - 0.02], [0, 0.035 + (stageH - 0.055) / 2, 0]);
  box(base, cream, [stageW + 0.02, 0.02, stageD + 0.02], [0, stageH - 0.01, 0]);
  box(base, edge, [stageW * 0.62, 0.006, stageD * 0.5], [0, stageH + 0.003, 0]);
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      box(base, cream, [0.1, stageH * (2 - k) / 3, stageD * 0.7], [sx * (stageW / 2 + 0.05 + k * 0.1), stageH * (2 - k) / 6, 0]);
    }
    // Lamp posts at the stage's front corners
    const lx = sx * (stageW / 2 - 0.05), lz = stageD / 2 - 0.05;
    box(base, rib, [0.026, 0.34, 0.026], [lx, stageH + 0.17, lz]);
    base.add(light, new THREE.SphereGeometry(0.032, 10, 8), { pos: [lx, stageH + 0.38, lz] });
  }

  // Ticket booth in front, to the side, with a striped roof
  const bx = stageW / 2 + 0.36, bz = Math.min(halfD - 0.22, towerZ + 0.22);
  box(base, cream, [0.32, 0.03, 0.3], [bx, 0.015, bz]);
  box(base, inner, [0.25, 0.27, 0.23], [bx, 0.03 + 0.135, bz]);
  box(base, sharedWindowMaterial, [0.13, 0.08, 0.01], [bx, 0.03 + 0.175, bz + 0.116]);
  box(base, cream, [0.29, 0.02, 0.27], [bx, 0.03 + 0.28, bz]);
  stripedCone(base, edge, cream, 0.21, 0.01, 0.13, 0.03 + 0.29, 8, bx, bz);
  base.flushInto(root);

  // The moons on the towers' outer faces
  const moonMat = moonMaterial(!!style.pearl);
  for (const side of [-1, 1]) {
    const moon = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.13 : 0.1, 22, 14), moonMat);
    moon.scale.z = 0.55;
    moon.position.set(0, centerY, side * (towerZ + towerR * 1.15 + 0.012));
    root.add(moon);
  }

  // The wheel: a light ring with a cream outer lip, a deep inner lip and lantern windows, a small
  // inner ring, few strong cream spokes, ties and a cream hub
  const rotor = new THREE.Group();
  rotor.position.y = centerY;
  const wheel = new StaticGeometryBatcher();
  const at = (a: number, r: number, z: number) => new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z);
  const rIn = radius - band / 2, rOut = radius + band / 2;
  for (const z of [-gap, gap]) {
    wheel.add(ring, annulus(rIn, rOut, depth, 96), { pos: [0, 0, z] });
    wheel.add(cream, annulus(rOut, rOut + 0.026, depth * 1.12, 96), { pos: [0, 0, z] });
    wheel.add(edge, annulus(rIn - 0.016, rIn, depth * 1.12, 96), { pos: [0, 0, z] });
    wheel.add(inner, annulus(radius * 0.34, radius * 0.34 + band * 0.42, depth * 0.9, 48), { pos: [0, 0, z] });
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count;
      if (i % 2 === 0) beam(wheel, cream, at(a, 0.17, z * 0.6), at(a, rIn - 0.016, z), big ? 0.034 : 0.028);
      // A lantern window with a cream frame between two cabins, on both faces
      const w = at(a + Math.PI / count, radius, 0);
      for (const f of [-1, 1]) {
        const rot: [number, number, number] = [0, f > 0 ? 0 : Math.PI, 0];
        wheel.add(cream, new THREE.RingGeometry(band * 0.31, band * 0.41, 18), { pos: [w.x, w.y, z + f * (depth / 2 + 0.002)], rot });
        wheel.add(lantern, new THREE.CircleGeometry(band * 0.31, 18), { pos: [w.x, w.y, z + f * (depth / 2 + 0.003)], rot });
      }
    }
  }
  for (let i = 0; i < count; i++) {
    const a = i * Math.PI * 2 / count;
    beam(wheel, cream, at(a, radius, -gap), at(a, radius, gap), 0.02);
  }
  const hub = new THREE.CylinderGeometry(0.17, 0.17, gap * 1.5, 24);
  hub.rotateX(Math.PI / 2);
  wheel.add(cream, hub, {});
  for (const f of [-1, 1]) wheel.add(edge, new THREE.TorusGeometry(0.17, 0.02, 8, 28), { pos: [0, 0, f * gap * 0.75] });
  wheel.flushInto(rotor);
  root.add(rotor);

  // Stucco cabins with half walls, open windows and a pyramid roof
  const cabinH = big ? 0.25 : 0.2;
  const cabinW = big ? 0.26 : 0.21;
  const pods = Array.from({ length: count }, (_, i) => {
    const pod = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = stucco(style.cabins[i % style.cabins.length]);
    const pin = new THREE.CylinderGeometry(0.016, 0.016, gap * 2, 8);
    pin.rotateX(Math.PI / 2);
    parts.add(cream, pin, {});
    // The hanger is longer than half the ring band, so the cabin hangs clear of the rings
    const hang = band / 2 + 0.07;
    box(parts, cream, [0.024, hang, 0.024], [0, -hang / 2, 0]);
    const top = -hang, floorY = top - cabinH;
    parts.add(edge, new THREE.ConeGeometry(cabinW * 0.78, 0.07, 4), { pos: [0, top - 0.005, 0], rot: [0, Math.PI / 4, 0] });
    box(parts, cream, [cabinW + 0.04, 0.025, cabinW + 0.04], [0, top - 0.05, 0]);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(parts, paint, [0.022, cabinH, 0.022], [sx * cabinW / 2, floorY + cabinH / 2, sz * cabinW / 2]);
      }
    }
    for (const [w, d, x, z] of [[cabinW, 0.016, 0, cabinW / 2], [cabinW, 0.016, 0, -cabinW / 2], [0.016, cabinW, cabinW / 2, 0], [0.016, cabinW, -cabinW / 2, 0]]) {
      box(parts, paint, [w, cabinH * 0.4, d], [x, floorY + cabinH * 0.2, z]);
    }
    box(parts, cream, [cabinW + 0.024, 0.014, cabinW + 0.024], [0, floorY + cabinH * 0.4, 0]);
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

  root.userData.nightLightOffset = new THREE.Vector3(0, centerY, towerZ + 0.2);
  root.userData.nightLightColor = style.pearl ? 0xffe6e6 : 0xffd9a8;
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
    moonMat.emissiveIntensity = 0.3 + 0.6 * dreamFxUniforms.uGlow.value;
  };
  root.userData.animateRide(0);
  return root;
}

export function buildLanternFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildLanternWheel(seed, false);
}

export function buildLanternGrandFerrisWheel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  return buildLanternWheel(seed, true);
}

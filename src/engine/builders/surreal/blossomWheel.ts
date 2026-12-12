import * as THREE from 'three';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher, sharedWindowMaterial } from '../buildingBuilders';
import { CREAM, annulus, beam, box, stucco } from './builtKit';
import { calmGlow, cylinder, mysticGlass, mysticGold, satin } from './mysticKit';

/** The first palette (coral, teal, violet, champagne), kept for reference. */
export const ORIGINAL_BLOSSOM_PALETTES = [
  { rim: 0xd57374, plaster: 0xf2ab98, cabin: 0x86bcb2, glass: 0xb9eff0 },
  { rim: 0x609e9a, plaster: 0xa2c9b9, cabin: 0xf2ab8c, glass: 0xffdebc },
  { rim: 0x987daf, plaster: 0xd6bddf, cabin: 0xe7a1a6, glass: 0xffdae7 },
  { rim: 0xd6ae86, plaster: 0xf0dfcd, cabin: 0xd39392, glass: 0xc3deef }
];

/**
 * House colours like the other rides: a warm ring a step deeper than the
 * piers, cabins in one gentle counter-colour, glass tinted warm and light so
 * the cabins read bright instead of dark. Lachs, Pfirsich, Rosa, Perlmutt.
 */
const palettes = [
  { rim: 0xf0a090, plaster: 0xf6cbbb, cabin: 0xbccfb0, glass: 0xfff1e2 },
  { rim: 0xf4b890, plaster: 0xf8dcc4, cabin: 0xf2b8c0, glass: 0xfff3e4 },
  { rim: 0xe8a4b4, plaster: 0xf5d0d4, cabin: 0xf6d09e, glass: 0xffeef0 },
  { rim: 0xe6d0bc, plaster: 0xfaf2ea, cabin: 0xefc6be, glass: 0xf6eef6 }
];

const turn = Math.PI * 2;

/** A curved, tapering pier. The space between the two piers frames the entrance. */
function archPier(height: number, span: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(span - 0.083, 0);
  shape.bezierCurveTo(span * 0.66, height * 0.73, 0.10, height * 0.91, -0.02, height - 0.09);
  shape.lineTo(0.02, height + 0.03);
  shape.bezierCurveTo(span * 0.52, height * 0.92, span * 0.77, height * 0.7, span + 0.083, 0);
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.095, bevelSegments: 2, bevelSize: 0.012, bevelThickness: 0.012, curveSegments: 16
  }).translate(0, 0, -0.0475);
}

export function buildBlossomWheel(seed: number, big: boolean): THREE.Group {
  const root = new THREE.Group();
  const palette = palettes[seed % palettes.length];
  const rim = satin(palette.rim);
  const plaster = stucco(palette.plaster);
  const porcelain = satin(CREAM);
  const enamel = satin(palette.cabin);
  const gold = mysticGold();
  const glow = calmGlow(0xffebc6);
  const radius = big ? 1.72 : 1.12;
  const count = big ? 16 : 10;
  const gap = big ? 0.225 : 0.19;
  const centerY = radius + (big ? 0.56 : 0.50);
  const hubR = big ? 0.205 : 0.155;
  const span = big ? 0.96 : 0.66;
  const base = new StaticGeometryBatcher();

  // A low landing with a curved apron and a small ticket window alongside it.
  const landingZ = big ? 0.68 : 0.44;
  const landingR = span * 0.66;
  box(base, plaster, [landingR * 2, 0.12, landingZ + 0.32], [0, 0.06, (landingZ - 0.32) / 2]);
  box(base, porcelain, [landingR * 2, 0.025, landingZ + 0.32], [0, 0.1325, (landingZ - 0.32) / 2]);
  for (let i = 0; i < 3; i++) {
    const r = landingR + i * 0.075;
    const h = 0.145 - i * 0.047;
    base.add(porcelain, new THREE.CylinderGeometry(r, r, h, 24, 1, false, -Math.PI / 2, Math.PI), {
      pos: [0, h / 2, landingZ], scale: [1, 1, 0.80]
    });
  }
  const boothX = span + 0.29;
  const boothZ = big ? 0.93 : 0.68;
  cylinder(base, enamel, 0.162, 0.162, 0.23, [boothX, 0.115, boothZ]);
  cylinder(base, sharedWindowMaterial, 0.147, 0.147, 0.13, [boothX, 0.295, boothZ]);
  cylinder(base, porcelain, 0.202, 0.202, 0.032, [boothX, 0.374, boothZ]);
  cylinder(base, rim, 0.086, 0.19, 0.073, [boothX, 0.426, boothZ]);
  base.add(glow, new THREE.SphereGeometry(0.043, 12, 8), { pos: [boothX, 0.496, boothZ] });

  const axleZ = gap + 0.138;
  beam(base, gold, new THREE.Vector3(0, centerY, -axleZ), new THREE.Vector3(0, centerY, axleZ), 0.065, 12);
  for (const side of [-1, 1]) {
    const z = side * axleZ;
    for (const sign of [-1, 1]) {
      const x = sign * span;
      base.add(plaster, archPier(centerY - 0.12, span), { pos: [0, 0.12, z], rot: [0, sign < 0 ? Math.PI : 0, 0] });
      box(base, rim, [0.25, 0.105, 0.21], [x, 0.0525, z]);
      box(base, porcelain, [0.265, 0.033, 0.23], [x, 0.12, z]);
    }
    // The porcelain moon is mounted on the outside of each bearing, visible from both paths.
    base.add(rim, new THREE.CylinderGeometry(hubR, hubR, 0.15, 36), {
      pos: [0, centerY, z], rot: [Math.PI / 2, 0, 0]
    });
    base.add(gold, new THREE.TorusGeometry(hubR * 0.84, 0.022, 8, 36), { pos: [0, centerY, z + side * 0.08] });
    base.add(glow, new THREE.SphereGeometry(hubR * 0.77, 20, 12), {
      pos: [0, centerY, z + side * 0.077], scale: [1, 1, 0.65]
    });
  }
  base.flushInto(root);

  const rotor = new THREE.Group();
  rotor.position.y = centerY;
  root.add(rotor);
  const wheel = new StaticGeometryBatcher();
  const step = turn / count;
  const point = (angle: number, r: number, z = 0) => new THREE.Vector3(r * Math.cos(angle), r * Math.sin(angle), z);
  const band = big ? 0.052 : 0.042;
  for (const side of [-1, 1]) {
    const z = side * gap;
    wheel.add(rim, annulus(radius - band, radius + band, 0.052, 48), { pos: [0, 0, z] });
    wheel.add(gold, new THREE.TorusGeometry(radius + band, 0.012, 6, 96), { pos: [0, 0, z] });
    for (let i = 0; i < count; i++) {
      const lamp = point((i + 0.5) * step, radius, z + side * 0.027);
      wheel.add(glow, new THREE.SphereGeometry(band * 0.52, 10, 6), { pos: lamp.toArray() });
    }
  }

  // A single, open rosette keeps its outline when viewed obliquely. Each petal
  // forks to two cabin pins before the cabins enter its plane at the top.
  const tipRadius = radius - (big ? 0.48 : 0.41);
  const wire = big ? 0.031 : 0.024;
  wheel.add(rim, new THREE.CylinderGeometry(hubR, hubR, 0.11, 32), { rot: [Math.PI / 2, 0, 0] });
  wheel.add(gold, new THREE.TorusGeometry(hubR, wire, 8, 40));
  for (let i = 0; i < count; i += 2) {
    const angle = (i + 0.5) * step;
    const tip = point(angle, tipRadius);
    // Keep the fork on the rim faces so the hanging cabins clear it at the crest.
    beam(wheel, gold, point(angle, tipRadius, -gap), point(angle, tipRadius, gap), wire * 0.7, 8);
    for (const sign of [-1, 1]) {
      const spread = sign * step;
      const curve = new THREE.CubicBezierCurve3(
        point(angle + spread * 0.19, hubR),
        point(angle + spread * 0.40, tipRadius * 0.5),
        point(angle + spread * 1.14, tipRadius * 0.82),
        tip
      );
      wheel.add(porcelain, new THREE.TubeGeometry(curve, 18, wire, 8));
      const pinAngle = angle + spread * 0.5;
      for (const side of [-1, 1]) {
        const z = side * gap;
        beam(wheel, gold, point(angle, tipRadius, z), point(pinAngle, radius, z), wire * 0.67, 8);
      }
    }
    wheel.add(rim, new THREE.SphereGeometry(wire * 1.65, 12, 8), { pos: tip.toArray() });
  }
  wheel.flushInto(rotor);

  // Panoramic cabins with a curved enamel belly and a shallow ivory roof.
  const cabinR = big ? 0.166 : 0.131;
  const cabinY = big ? -0.20 : -0.172;
  const pods = Array.from({ length: count }, (_, i) => {
    const pod = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = i % 2 === 0 ? enamel : rim;
    beam(parts, gold, new THREE.Vector3(0, 0, -gap), new THREE.Vector3(0, 0, gap), 0.018, 8);
    cylinder(parts, gold, 0.021, 0.036, 0.085, [0, -0.0425, 0], 10);
    const belly = new THREE.SphereGeometry(cabinR, 20, 6, 0, turn, Math.PI / 2, Math.PI / 2);
    parts.add(paint, belly, { pos: [0, cabinY, 0], scale: [1, 0.84, 1] });
    parts.add(gold, new THREE.CylinderGeometry(cabinR * 1.02, cabinR * 1.02, 0.017, 20, 1, true), {
      pos: [0, cabinY, 0]
    });
    const roofY = cabinY + cabinR * 0.73;
    cylinder(parts, porcelain, cabinR * 0.61, cabinR, 0.04, [0, roofY + 0.02, 0], 20);
    parts.flushInto(pod);
    const window = new THREE.Mesh(
      new THREE.CylinderGeometry(cabinR * 0.94, cabinR, roofY - cabinY, 20, 1, true),
      mysticGlass(palette.glass)
    );
    window.position.y = (roofY + cabinY) / 2;
    pod.add(window);
    root.add(pod);
    if (big || i % 2 === 0) {
      addSeat(root, {
        object: pod, local: new THREE.Vector3(0, cabinY - cabinR * 0.58, 0),
        face: new THREE.Vector3(0, 0, 1), pose: 'pod'
      });
    }
    return pod;
  });

  root.userData.nightLightOffset = new THREE.Vector3(0, centerY, axleZ);
  root.userData.nightLightColor = 0xffdfb8;
  root.userData.nightLightPriority = 1;
  root.userData.animateRide = (time: number) => {
    const angle = time * (big ? 0.10 : 0.14);
    rotor.rotation.z = angle;
    pods.forEach((pod, i) => {
      const a = angle + i * step;
      pod.position.set(radius * Math.cos(a), centerY + radius * Math.sin(a), 0);
      pod.rotation.z = 0.028 * Math.sin(time * 0.85 + i);
    });
  };
  root.userData.animateRide(0);
  return root;
}

/** "Blütenrad" as its own buildings (3×2 and 4×3), the same in both views. */
export function buildBlossomFerrisWheel(seed: number, _level?: number): THREE.Group {
  return buildBlossomWheel(seed, false);
}

export function buildBlossomGrandFerrisWheel(seed: number, _level?: number): THREE.Group {
  return buildBlossomWheel(seed, true);
}

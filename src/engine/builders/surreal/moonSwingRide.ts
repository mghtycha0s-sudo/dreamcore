import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { withCloudShadow } from '../../shaders/cloudShadow';
import { withMaterialShimmer } from '../../shaders/materialShimmer';
import { StaticGeometryBatcher, pastelMaterial } from '../buildingBuilders';
import { rideCycle } from '../flatRideBuilders';
import { moonPalette } from '../moonHouse';
import { moonBrass } from '../stationArchitecture';
import { nacreMaterial } from './builtKit';
import { beam, calmGlow, cylinder, mysticGold, satin } from './mysticKit';

/*
 * "Mondwiege": an extra design of the Kettenkarussell (`park_swing_ride`, 2×2),
 * after docs/the-fold/Gebaeude.md, section 6, in the style of the Mondhaus.
 *
 * From afar: a tall slim tower that carries a large opal crescent moon, tilted
 * like a cradle, over an open, roofless crown. The crown is only a narrow
 * ribbed porcelain ring with a gold inner edge, so the tower and the sky show
 * through. Ten blossom cups hang from it on fine gold chains above a flower-
 * shaped dais in the colours of the Mondhaus palettes.
 *
 * Up close: a glowing pearl rests in the hollow of the moon, which sways gently
 * on its cradle; between the chains hang fine gold garlands, each with a small light
 * at its lowest point; each seat is a cup of five petals on a rose-gold calyx.
 *
 * Same ride cycle, seats and boarding as the other swing rides.
 */

interface CradlePalette {
  name: string;
  /** Dais and every other blossom cup. */
  wall: number;
  /** The tower. */
  roof: number;
  /** Calyx bowls and cushions of the cups. */
  accent: number;
  /** Light colour of the garland pearls, the moon pearl and the night light. */
  glow: number;
  /** Mother-of-pearl instead of plaster and satin. */
  nacre?: boolean;
}

const PORCELAIN = 0xfbf3ea;
const CREAM = 0xfaf0e2;
const OPAL = 0xfff1e6;
const WARM_GLOW = 0xffd9b4;

/** The extra thirteenth variant after the twelve Mondhaus palettes. */
const PEARL_CRADLE: CradlePalette = {
  name: 'Perlmutt', wall: 0xeed2dc, roof: 0xfaf3ec, accent: 0xc9a9b8, glow: 0xf1e4ff, nacre: true
};

/** Colour by seed: the twelve Mondhaus palettes, then Perlmutt (a click on a built ride moves on by one). */
export function cradlePalette(seed: number): CradlePalette {
  const count = 13;
  const i = ((Math.trunc(seed) % count) + count) % count;
  if (i === 12) return PEARL_CRADLE;
  const p = moonPalette(i);
  return { name: p.name, wall: p.wall, roof: p.roof, accent: p.accent, glow: WARM_GLOW };
}

const nacreCache = new Map<number, THREE.MeshPhysicalMaterial>();
const moonMats = new Map<number, THREE.MeshPhysicalMaterial>();
/** The opal moon: mother-of-pearl with a faint inner light so it stays pale on its shaded side. */
function opal(color: number): THREE.MeshPhysicalMaterial {
  let material = moonMats.get(color);
  if (!material) {
    const base = nacreMaterial(color);
    base.emissive = new THREE.Color(color);
    base.emissiveIntensity = 0.16;
    material = withMaterialShimmer(withCloudShadow(base), 'ceramic');
    moonMats.set(color, material);
  }
  return material;
}
/** Mother-of-pearl with cloud shadows and the ceramic shimmer, made once per colour. */
function nacre(color: number): THREE.MeshPhysicalMaterial {
  let material = nacreCache.get(color);
  if (!material) {
    material = withMaterialShimmer(withCloudShadow(nacreMaterial(color)), 'ceramic');
    nacreCache.set(color, material);
  }
  return material;
}

// Ride geometry. Chains hang from the underside of the ring.
const COUNT = 10;
const ATTACH = 0.52;
const CHAIN = 1.0;
const REST_Y = 1.46;
const LIFT = 0.34;
const MAX_TILT = 0.42;
const TOWER_TOP = 2.08;
// The ring: a rounded band, ribbed outside
const RING_IN = 0.49;
const RING_OUT = 0.6;
const RING_H = 0.075;
// The crescent: outer circle minus an offset inner circle
const MOON_R = 0.38;
const MOON_INNER = 0.315;
const MOON_SHIFT = 0.165;
const MOON_TILT = 0.5;

/** A crescent in the XY plane, opening towards +y tilted by `tilt`, its belly at the origin, centred in z. */
function crescentGeometry(): THREE.BufferGeometry {
  const R = MOON_R, r = MOON_INNER, d = MOON_SHIFT;
  const x = (d * d + R * R - r * r) / (2 * d);
  const y = Math.sqrt(R * R - x * x);
  const outerFrom = Math.atan2(y, x);
  const innerAt = Math.atan2(y, x - d);
  const shape = new THREE.Shape();
  shape.moveTo(x, y);
  shape.absarc(0, 0, R, outerFrom, Math.PI * 2 - outerFrom, false);
  shape.absarc(d, 0, r, Math.PI * 2 - innerAt, innerAt, true);
  const depth = 0.07, bevel = 0.03;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 4, curveSegments: 48
  });
  geo.translate(0, 0, -depth / 2);
  // Opening up, then tilted; the belly (opposite the opening) to the origin
  geo.rotateZ(Math.PI / 2 + MOON_TILT);
  geo.translate(-Math.sin(MOON_TILT) * (R + bevel * 0.8), Math.cos(MOON_TILT) * (R + bevel * 0.8), 0);
  return mergeVertices(geo);
}

/** A flat flower of ten soft lobes (one under each seat), lying on the ground. */
function daisGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const steps = 160;
  for (let i = 0; i <= steps; i++) {
    const a = i / steps * Math.PI * 2;
    const r = 0.765 + 0.06 * Math.cos(a * COUNT);
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.016, bevelSegments: 3, curveSegments: 4
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.016, 0);
  return mergeVertices(geo);
}

/** Rounded section of the ring, revolved. */
function ringGeometry(): THREE.BufferGeometry {
  const h = RING_H / 2, c = 0.022, pts: THREE.Vector2[] = [];
  const corner = (cx: number, cy: number, from: number) => {
    for (let k = 0; k <= 4; k++) {
      const a = from + k / 4 * Math.PI / 2;
      pts.push(new THREE.Vector2(cx + Math.cos(a) * c, cy + Math.sin(a) * c));
    }
  };
  corner(RING_OUT - c, -h + c, -Math.PI / 2);
  corner(RING_OUT - c, h - c, 0);
  corner(RING_IN + c, h - c, Math.PI / 2);
  corner(RING_IN + c, -h + c, Math.PI);
  pts.push(pts[0].clone());
  return new THREE.LatheGeometry(pts, 72);
}

/** Euler (XYZ) for: tilt about x first, then turn about y. */
function tiltThenTurn(tilt: number, turn: number): [number, number, number] {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, turn, 0, 'YXZ'));
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  return [e.x, e.y, e.z];
}

export function buildMoonSwingRide(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const p = cradlePalette(seed);
  const plaster = (c: number) => p.nacre ? nacre(c) : pastelMaterial(c);
  const glaze = (c: number) => p.nacre ? nacre(c) : satin(c);
  const brass = moonBrass(), gold = mysticGold();
  const porcelain = glaze(PORCELAIN);
  const light = calmGlow(p.glow);
  root.userData.bounceColor = new THREE.Color(p.wall);

  // Flower dais with a cream centre and a rose-gold line, then the slim tower
  const base = new StaticGeometryBatcher();
  base.add(plaster(p.wall), daisGeometry());
  cylinder(base, plaster(CREAM), 0.6, 0.6, 0.024, [0, 0.087, 0], 64);
  base.add(brass, new THREE.TorusGeometry(0.6, 0.007, 5, 72), { pos: [0, 0.099, 0], rot: [-Math.PI / 2, 0, 0] });
  const tower = [
    [0.001, 0.09], [0.2, 0.09], [0.205, 0.115], [0.17, 0.15], [0.115, 0.21], [0.088, 0.32],
    [0.078, 0.9], [0.068, 1.7], [0.064, TOWER_TOP - 0.03], [0.05, TOWER_TOP], [0.001, TOWER_TOP]
  ].map(([r, y]) => new THREE.Vector2(r, y));
  base.add(glaze(p.roof), new THREE.LatheGeometry(tower, 28));
  base.add(brass, new THREE.TorusGeometry(0.112, 0.01, 6, 32), { pos: [0, 0.215, 0], rot: [-Math.PI / 2, 0, 0] });
  base.add(brass, new THREE.TorusGeometry(0.067, 0.008, 6, 28), { pos: [0, TOWER_TOP - 0.06, 0], rot: [-Math.PI / 2, 0, 0] });
  // The cradle the moon rests in
  cylinder(base, brass, 0.06, 0.045, 0.05, [0, TOWER_TOP + 0.02, 0], 20);
  base.add(brass, new THREE.SphereGeometry(0.035, 14, 10), { pos: [0, TOWER_TOP + 0.05, 0] });
  base.flushInto(root);

  // The moon, turning slowly on the tower, with a pearl resting in its hollow
  const moon = new THREE.Group();
  moon.position.y = TOWER_TOP + 0.06;
  const moonParts = new StaticGeometryBatcher();
  moonParts.add(opal(p.nacre ? 0xf6e8f4 : OPAL), crescentGeometry());
  const open = Math.PI / 2 + MOON_TILT;
  const belly = MOON_R + 0.024;
  const centre = new THREE.Vector2(-Math.sin(MOON_TILT) * belly, Math.cos(MOON_TILT) * belly);
  const pearlAt = centre.clone().add(new THREE.Vector2(Math.cos(open), Math.sin(open)).multiplyScalar(MOON_SHIFT + 0.02));
  moonParts.add(calmGlow(p.nacre ? 0xeedcff : 0xffd6b0), new THREE.SphereGeometry(0.09, 20, 14), {
    pos: [pearlAt.x, pearlAt.y, 0]
  });
  moonParts.flushInto(moon);
  root.add(moon);

  // The crown: a sleeve on the tower, ten spokes and the ribbed ring; it turns and climbs
  const crown = new THREE.Group();
  const top = new StaticGeometryBatcher();
  cylinder(top, porcelain, 0.115, 0.115, 0.17, [0, 0.01, 0], 24);
  for (const y of [-0.075, 0.095]) {
    top.add(brass, new THREE.TorusGeometry(0.117, 0.009, 6, 28), { pos: [0, y, 0], rot: [-Math.PI / 2, 0, 0] });
  }
  top.add(porcelain, ringGeometry());
  const ribs = 40;
  for (let i = 0; i < ribs; i++) {
    const a = (i + 0.5) * Math.PI * 2 / ribs;
    top.add(porcelain, new THREE.CylinderGeometry(0.012, 0.012, RING_H * 0.78, 6), {
      pos: [Math.cos(a) * (RING_OUT - 0.002), 0, Math.sin(a) * (RING_OUT - 0.002)]
    });
  }
  top.add(gold, new THREE.TorusGeometry(RING_IN + 0.006, 0.013, 6, 72), {
    pos: [0, RING_H / 2 - 0.006, 0], rot: [-Math.PI / 2, 0, 0]
  });
  const step = Math.PI * 2 / COUNT;
  const under = -RING_H / 2;
  for (let i = 0; i < COUNT; i++) {
    const a = i * step;
    const dx = Math.cos(a), dz = Math.sin(a);
    // Five spokes, every other hanger: a star rather than a wheel
    if (i % 2 === 0) {
      beam(top, porcelain, new THREE.Vector3(dx * 0.11, 0, dz * 0.11), new THREE.Vector3(dx * (RING_IN + 0.01), 0, dz * (RING_IN + 0.01)), 0.014, 8);
    }
    // Rose-gold hanger under the ring for each chain pair
    top.add(brass, new THREE.SphereGeometry(0.016, 10, 8), { pos: [dx * ATTACH, under - 0.006, dz * ATTACH] });
    // A fine garland to the next hanger with a light at its lowest point
    const b = a + step;
    const from = new THREE.Vector3(dx * ATTACH, under - 0.01, dz * ATTACH);
    const to = new THREE.Vector3(Math.cos(b) * ATTACH, under - 0.01, Math.sin(b) * ATTACH);
    const mid = from.clone().lerp(to, 0.5).setY(under - 0.12);
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    top.add(gold, new THREE.TubeGeometry(curve, 12, 0.0035, 4, false));
    const low = curve.getPoint(0.5);
    top.add(light, new THREE.SphereGeometry(0.03, 12, 10), { pos: [low.x, low.y - 0.024, low.z] });
  }
  top.flushInto(crown);
  root.add(crown);

  // Blossom cups on fine gold chains, hinged under the ring: local +x points out, +z ahead
  const seatY = -CHAIN;
  const swings = Array.from({ length: COUNT }, (_, i) => {
    const a = i * step;
    const arm = new THREE.Group();
    arm.position.set(Math.cos(a) * ATTACH, under - 0.012, Math.sin(a) * ATTACH);
    arm.rotation.y = -a;
    const swing = new THREE.Group();
    const cup = new StaticGeometryBatcher();
    const petal = glaze(i % 2 ? PORCELAIN : p.wall);
    for (const side of [-1, 1]) {
      beam(cup, gold, new THREE.Vector3(side * 0.012, 0, 0), new THREE.Vector3(side * 0.062, seatY + 0.085, 0), 0.0045, 4);
    }
    // Calyx: a small bowl in the accent colour on a rose-gold ring
    const calyx = glaze(p.accent);
    cup.add(calyx, new THREE.SphereGeometry(0.06, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), {
      pos: [0, seatY + 0.004, 0]
    });
    cup.add(brass, new THREE.TorusGeometry(0.058, 0.007, 5, 24), { pos: [0, seatY + 0.004, 0], rot: [-Math.PI / 2, 0, 0] });
    cup.add(brass, new THREE.SphereGeometry(0.014, 8, 6), { pos: [0, seatY - 0.06, 0] });
    cylinder(cup, calyx, 0.05, 0.05, 0.014, [0, seatY + 0.008, 0], 16);
    // Five petals, opening outwards; none straight ahead of the rider
    for (let k = 0; k < 5; k++) {
      const turn = Math.PI / 5 + k * Math.PI * 2 / 5;
      cup.add(petal, new THREE.SphereGeometry(1, 14, 10), {
        pos: [Math.sin(turn) * 0.056, seatY + 0.042, Math.cos(turn) * 0.056],
        rot: tiltThenTurn(0.38, turn),
        scale: [0.043, 0.068, 0.015]
      });
    }
    cup.flushInto(swing);
    arm.add(swing);
    crown.add(arm);
    return swing;
  });

  root.userData.nightLightOffset = new THREE.Vector3(0, TOWER_TOP + 0.3, 0);
  root.userData.nightLightColor = p.nacre ? 0xe6d8ff : 0xffd2b0;
  root.userData.nightLightPriority = 1;

  const ride = rideCycle(seed, 3.5, 12, 4);
  // The crescent faces along a local axis, so from every diagonal game view it shows at 45°, never edge-on
  const swayPhase = (seed % 13) * 0.5;
  root.userData.animateRide = (elapsed: number) => {
    const { speed, travel } = ride.at(elapsed);
    crown.position.y = REST_Y + LIFT * THREE.MathUtils.smoothstep(speed, 0, 0.8);
    crown.rotation.y = -travel * 1.15 - seed % 12;
    swings.forEach((swing, i) => {
      swing.rotation.z = speed * speed * (MAX_TILT + Math.sin(travel * 1.7 + i * Math.PI * 0.4) * 0.035);
    });
    // A slow, gentle sway on its cradle
    moon.rotation.y = Math.sin(elapsed * 0.21 + swayPhase) * 0.32;
  };
  root.userData.animateRide(0);

  for (const swing of swings) {
    addSeat(root, {
      object: swing, local: new THREE.Vector3(0, seatY + 0.016, 0), face: new THREE.Vector3(0, 0, 1),
      pose: 'ride', gate: ride.gate, kind: 'rotor'
    });
  }
  return root;
}

import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher, orbMaterial, pastelMaterial } from '../buildingBuilders';
import { moonPalette } from '../moonHouse';
import { moonBrass, stationRose } from '../stationArchitecture';
import { CREAM, UP, nacreMaterial } from './builtKit';
import {
  ARCH_FOOT, ARCH_PORCELAIN, SLIM_ARCH, addGateArch, addRibbon, addSlimPost, archFits, ribbonMaterials,
  ribbonUnderside, type RibbonSize, type TrackFrame
} from './coasterRibbon';
import { calmGlow, satin, stoneOf } from './mysticKit';

/*
 * Mondspirale (Bauform of `park_coaster`, 4×3), second version.
 *
 * A rosé band climbs in a soft, narrowing spiral around a free-standing opal
 * moon. At the top the cars glide for a moment almost level past the moon,
 * then a single wide bend carries them down the west side and back under the
 * roof of the small station. The ride passes the same side of the moon twice,
 * the second time from higher up and closer in.
 *
 * The track is drawn with one stroke: its plan is built from curvature along
 * the arc length (straight, clothoid, narrowing spiral, clothoid, straight,
 * clothoid, wide arc, clothoid), so it only ever turns left and the radius
 * never jumps. The height profile is laid over it separately: level at the
 * platform, an even climb with eased ends, a rounded summit, one long descent
 * that comes back level before the platform. Band, supports and cars all use
 * the same curve. The first version is kept in `legacyMoonSpiralCoaster.ts`.
 */

type Point = [number, number, number];

const RIBBON: RibbonSize = { width: 0.13, height: 0.07, centre: 0, capWidth: 0.11, capHeight: 0.016 };

/** Plan of the circuit, lengths along the plan curve. */
const PLAN = {
  /** Straight, level platform track. */
  platform: 0.86,
  /** Clothoid from the straight into the spiral. */
  entry: 0.7,
  /** The spiral narrows from r1 to r2 over this many turns. */
  r1: 1.0, r2: 0.86, turns: 1.36,
  /** Clothoid out of the spiral, the straight along the north side (solved), clothoid into the wide arc. */
  exit: 0.55, north: 0.8, swoopIn: 0.55,
  /** Radius of the wide arc down the west side (solved), clothoid back onto the platform straight. */
  swoopR: 0.95, home: 0.65
};
/** Height at the platform, at the summit, and the moon. */
const STATION_Y = 0.3, SUMMIT_Y = 2.0;
const MOON_Y = 1.92, MOON_R = 0.45;
/** The platform track runs along z = STATION_Z, heading east (+x). */
const STATION_Z = 0.85;
/** Plan step of the integration and of the curve's control points. */
const PLAN_STEP = 0.01, CONTROL_STEP = 0.05;

const smoother = (u: number) => {
  const t = Math.min(1, Math.max(0, u));
  return t * t * t * (t * (6 * t - 15) + 10);
};

/**
 * Eased ramp 0 → 1: the grade rises over the first `e1` of the way, stays even,
 * and falls back to level over the last `e2`.
 */
function easedRamp(u: number, e1: number, e2: number): number {
  const t = Math.min(1, Math.max(0, u));
  const total = 1 - (e1 + e2) / 2;
  let f: number;
  if (t < e1) f = t / 2 - e1 / (2 * Math.PI) * Math.sin(Math.PI * t / e1);
  else if (t <= 1 - e2) f = e1 / 2 + (t - e1);
  else {
    const v = 1 - t;
    f = total - (v / 2 - e2 / (2 * Math.PI) * Math.sin(Math.PI * v / e2));
  }
  return f / total;
}

interface PlanSample { x: number; z: number; psi: number; k: number; s: number; seg: number }

/** Curvature (left turns only) of each plan piece, by the share u of its length. */
function planPieces(north: number, swoopR: number): { len: number; k: (u: number) => number }[] {
  const k1 = 1 / PLAN.r1, k2 = 1 / PLAN.r2, kw = 1 / swoopR;
  const spiral = PLAN.turns * 2 * Math.PI / ((k1 + k2) / 2);
  const pieces = [
    { len: PLAN.platform, k: () => 0 },
    { len: PLAN.entry, k: (u: number) => k1 * smoother(u) },
    { len: spiral, k: (u: number) => k1 + (k2 - k1) * smoother(u) },
    { len: PLAN.exit, k: (u: number) => k2 * (1 - smoother(u)) },
    { len: north, k: () => 0 },
    { len: PLAN.swoopIn, k: (u: number) => kw * smoother(u) },
    { len: 0, k: () => kw },
    { len: PLAN.home, k: (u: number) => kw * (1 - smoother(u)) }
  ];
  // The wide arc takes whatever is left of two full turns
  let turned = 0;
  for (const piece of pieces) {
    const n = Math.max(1, Math.round(piece.len / PLAN_STEP));
    for (let i = 0; i < n; i++) turned += piece.k((i + 0.5) / n) * piece.len / n;
  }
  pieces[6].len = Math.max(0, (4 * Math.PI - turned) * swoopR);
  return pieces;
}

function tracePlan(north: number, swoopR: number): { samples: PlanSample[]; end: [number, number]; length: number } {
  const samples: PlanSample[] = [];
  let x = 0, z = 0, psi = 0, s = 0;
  planPieces(north, swoopR).forEach((piece, seg) => {
    const n = Math.max(1, Math.round(piece.len / PLAN_STEP));
    const h = piece.len / n;
    for (let i = 0; i < n; i++) {
      const k = piece.k((i + 0.5) / n);
      samples.push({ x, z, psi, k, s, seg });
      // psi = 0 heads east (+x); a left turn heads north (−z)
      const mid = psi + k * h / 2;
      x += Math.cos(mid) * h;
      z -= Math.sin(mid) * h;
      psi += k * h;
      s += h;
    }
  });
  return { samples, end: [x, z], length: s };
}

export interface MoonSpiralTrack {
  path: THREE.CatmullRomCurve3;
  /** 3D length of the circuit. */
  length: number;
  /** Plan samples moved into place, with their height. */
  points: (PlanSample & { y: number })[];
  /** Centre of the spiral (and of the moon) in plan. */
  centre: THREE.Vector2;
  /** Where the lead car stops, as a share of the 3D length. */
  stopU: number;
  /** Summit glide, as plan arc length. */
  summit: [number, number];
}

let cachedTrack: MoonSpiralTrack | undefined;

/** The circuit is the same for every Mondspirale, so it is built once (exported for checks in the browser). */
export function moonSpiralTrack(): MoonSpiralTrack {
  if (cachedTrack) return cachedTrack;
  // Close the loop: solve the north straight and the wide arc's radius (2D Newton)
  let north = PLAN.north, swoopR = PLAN.swoopR;
  for (let it = 0; it < 30; it++) {
    const r = tracePlan(north, swoopR).end;
    if (Math.hypot(r[0], r[1]) < 1e-7) break;
    const eps = 1e-4;
    const a = tracePlan(north + eps, swoopR).end, b = tracePlan(north, swoopR + eps).end;
    const j00 = (a[0] - r[0]) / eps, j10 = (a[1] - r[1]) / eps, j01 = (b[0] - r[0]) / eps, j11 = (b[1] - r[1]) / eps;
    const det = j00 * j11 - j01 * j10;
    north += THREE.MathUtils.clamp((-r[0] * j11 + r[1] * j01) / det, -0.2, 0.2);
    swoopR += THREE.MathUtils.clamp((-j00 * r[1] + j10 * r[0]) / det, -0.2, 0.2);
  }
  const plan = tracePlan(north, swoopR);
  const L = plan.length;
  const segStart = (seg: number) => plan.samples.find(q => q.seg === seg)!.s;

  // Height, separately from the plan: level platform, even climb, a short
  // almost level glide past the moon, one long descent that ends level
  const climbFrom = PLAN.platform + 0.15, climbTo = segStart(3) - 0.2;
  const glideTo = climbTo + 0.5, descentTo = L - 0.12;
  const heightAt = (s: number) => {
    if (s < climbFrom || s >= descentTo) return STATION_Y;
    if (s < climbTo) return STATION_Y + (SUMMIT_Y - STATION_Y) * easedRamp((s - climbFrom) / (climbTo - climbFrom), 0.18, 0.3);
    if (s < glideTo) return SUMMIT_Y;
    return SUMMIT_Y - (SUMMIT_Y - STATION_Y) * easedRamp((s - glideTo) / (descentTo - glideTo), 0.28, 0.22);
  };

  // Centre the circuit across the 4 fields; the platform runs along STATION_Z
  const xs = plan.samples.map(q => q.x);
  const dx = -(Math.min(...xs) + Math.max(...xs)) / 2;
  const points = plan.samples.map(q => ({ ...q, x: q.x + dx, z: q.z + STATION_Z, y: heightAt(q.s) }));

  // Spiral centre: mean centre of curvature along the spiral
  const centre = new THREE.Vector2();
  let n = 0;
  for (const q of points) {
    if (q.seg !== 2) continue;
    centre.x += q.x - Math.sin(q.psi) / q.k;
    centre.y += q.z - Math.cos(q.psi) / q.k;
    n++;
  }
  centre.divideScalar(n);

  const every = Math.round(CONTROL_STEP / PLAN_STEP);
  const controls = points.filter((_, i) => i % every === 0).map(q => new THREE.Vector3(q.x, q.y, q.z));
  const path = new THREE.CatmullRomCurve3(controls, true, 'centripetal');
  path.arcLengthDivisions = 4000;
  const length = path.getLength();
  // The lead car stops near the east end of the straight; the train fits on it
  const stop = points[Math.round(0.72 / PLAN_STEP)];
  cachedTrack = {
    path, length, points, centre,
    stopU: nearestU(path, new THREE.Vector3(stop.x, STATION_Y, stop.z)),
    summit: [climbTo, glideTo]
  };
  return cachedTrack;
}

/** Arc-length share u of the curve point nearest to `target`. */
function nearestU(path: THREE.CatmullRomCurve3, target: THREE.Vector3): number {
  const p = new THREE.Vector3();
  let best = 0, bestD = Infinity;
  for (let i = 0; i < 2000; i++) {
    const u = i / 2000;
    const d = path.getPointAt(u, p).distanceToSquared(target);
    if (d < bestD) { bestD = d; best = u; }
  }
  return best;
}

function rod(batch: StaticGeometryBatcher, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, radius: number): void {
  const delta = b.clone().sub(a);
  const rot = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize()));
  batch.add(mat, new THREE.CylinderGeometry(radius, radius * 1.15, delta.length(), 8), {
    pos: a.clone().lerp(b, 0.5).toArray() as Point, rot: [rot.x, rot.y, rot.z]
  });
}

function roundedRect(halfW: number, halfD: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-halfW + radius, -halfD);
  s.lineTo(halfW - radius, -halfD);
  s.quadraticCurveTo(halfW, -halfD, halfW, -halfD + radius);
  s.lineTo(halfW, halfD - radius);
  s.quadraticCurveTo(halfW, halfD, halfW - radius, halfD);
  s.lineTo(-halfW + radius, halfD);
  s.quadraticCurveTo(-halfW, halfD, -halfW, halfD - radius);
  s.lineTo(-halfW, -halfD + radius);
  s.quadraticCurveTo(-halfW, -halfD, -halfW + radius, -halfD);
  return s;
}

/** A flat rounded slab lying in the ground plane, `thick` high, its bottom at y. */
function slab(halfW: number, halfD: number, radius: number, thick: number): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(roundedRect(halfW, halfD, radius), { depth: thick, bevelEnabled: false, curveSegments: 6 })
    .rotateX(-Math.PI / 2);
}

/** Half width of band plus car: other track within this plan distance would hit a post. */
const TRACK_CLEAR = 0.24;
/** Plan distance between supports. */
const SUPPORT_SPAN = 0.8;
/** The default camera looks from the south-west; the moon's "front" faces it. */
const FRONT = new THREE.Vector2(-1, 1).normalize();

export function buildMoonSpiralCoaster(seed: number, _level = 1, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const palette = moonPalette(seed);
  const wall = pastelMaterial(palette.wall), roof = pastelMaterial(palette.roof), accent = pastelMaterial(palette.accent);
  const cream = pastelMaterial(CREAM), porcelain = satin(ARCH_PORCELAIN), gold = moonBrass();
  const light = calmGlow(0xfff0d6);
  const track = moonSpiralTrack();
  const { path, length, points, centre } = track;

  const frame: TrackFrame = (u, point, tangent, right) => {
    path.getPointAt(u, point);
    path.getTangentAt(u, tangent);
    right.crossVectors(UP, tangent).normalize();
  };
  addRibbon(batch, ribbonMaterials(seed), frame, RIBBON, 720, true);

  // The moon on a slender porcelain stem. A rose-gold cup under it and a
  // narrow gap let it read as resting, not fixed; above it is open sky.
  const moonBottom = MOON_Y - MOON_R;
  const stemTop = moonBottom - 0.05;
  batch.add(stoneOf(ARCH_FOOT), new THREE.CylinderGeometry(0.15, 0.18, 0.05, 20), { pos: [centre.x, 0.025, centre.y] });
  batch.add(gold, new THREE.TorusGeometry(0.155, 0.007, 5, 28), { pos: [centre.x, 0.052, centre.y], rot: [-Math.PI / 2, 0, 0] });
  batch.add(porcelain, new THREE.CylinderGeometry(0.032, 0.05, stemTop, 14), { pos: [centre.x, stemTop / 2, centre.y] });
  batch.add(gold, new THREE.SphereGeometry(0.1, 20, 8, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), {
    pos: [centre.x, stemTop + 0.09, centre.y]
  });
  batch.add(nacreMaterial(0xf4cfe0), new THREE.SphereGeometry(MOON_R, 44, 30), { pos: [centre.x, MOON_Y, centre.y] });
  // The fine open rose-gold arc, tilted away from the camera
  batch.add(gold, new THREE.TorusGeometry(MOON_R + 0.07, 0.01, 6, 64, Math.PI * 1.45), {
    pos: [centre.x, MOON_Y, centre.y], rot: [-Math.PI / 2 + 0.38, 0.22, 2.6]
  });
  // The small light pearl floats above the moon, in the open middle of the top turn
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.065, 18, 12), orbMaterial(0xffbb95));
  pearl.position.set(centre.x, MOON_Y + MOON_R + 0.17, centre.y);
  pearl.userData.isFloatingOrb = true;
  pearl.userData.baseY = pearl.position.y;
  pearl.userData.orbPhase = (seed % 628) / 100;
  root.add(pearl);

  // Supports. Where the ground below is free of other track, a slim post (or a
  // gate arch where the track runs high). Otherwise, on the back of the spiral
  // only, a short arm from the moon. The front of the moon stays open.
  const under = ribbonUnderside(RIBBON);
  const plan = new THREE.Vector2();
  const L = points[points.length - 1].s + PLAN_STEP;
  const nearOther = (q: (typeof points)[number], radius: number) => points.some(o => {
    const along = Math.abs(o.s - q.s);
    if (Math.min(along, L - along) < 0.6) return false;
    return o.y < q.y - 0.05 && Math.hypot(o.x - q.x, o.z - q.z) < radius;
  });
  const onPlatform = (s: number) => s < PLAN.platform + 0.3 || s > L - 0.25;
  const moon = new THREE.Vector3(centre.x, MOON_Y, centre.y);
  // One even rhythm of supports along the whole circuit, like the bays of an
  // arcade. A support may shift a little to find free ground; where it cannot,
  // the back of the spiral gets a short arm from the moon, the front stays open.
  for (let s0 = PLAN.platform + 0.45; s0 < L - 0.3; s0 += SUPPORT_SPAN) {
    let placed = false;
    for (const shift of [0, 0.08, -0.08, 0.16, -0.16]) {
      const q = points[Math.round((s0 + shift) / PLAN_STEP)];
      if (!q || onPlatform(q.s)) continue;
      plan.set(q.x - centre.x, q.z - centre.y);
      if (plan.length() < MOON_R + 0.2) continue;
      const top = q.y + under - 0.004;
      const high = q.y > 1.25 && archFits(top + 0.016);
      if (nearOther(q, high ? TRACK_CLEAR + SLIM_ARCH.half : TRACK_CLEAR)) continue;
      // Across the track, from the plan heading
      if (high) addGateArch(batch, q.x, q.z, 0, top + 0.016, new THREE.Vector3(Math.sin(q.psi), 0, Math.cos(q.psi)));
      else addSlimPost(batch, q.x, q.z, 0, top);
      placed = true;
      break;
    }
    if (placed) continue;
    const q = points[Math.round(s0 / PLAN_STEP)];
    plan.set(q.x - centre.x, q.z - centre.y);
    if (q.seg < 2 || q.seg > 4 || plan.clone().normalize().dot(FRONT) > -0.2) continue;
    const end = new THREE.Vector3(q.x, q.y + under - 0.006, q.z);
    const toward = end.clone().sub(moon);
    if (toward.length() > MOON_R + 0.6) continue;
    const start = moon.clone().addScaledVector(toward.normalize(), MOON_R - 0.01);
    const inner = end.clone().addScaledVector(new THREE.Vector3(plan.x, 0, plan.y).normalize(), -0.04);
    rod(batch, porcelain, start, inner, 0.013);
    batch.add(gold, new THREE.SphereGeometry(0.017, 8, 6), { pos: inner.toArray() as Point });
  }

  // The station after the Moon House and the opal pavilion: a plaster
  // platform, the track on a low plinth, a soft rounded roof on four slim
  // porcelain columns with the opal skylight
  const stopPoint = path.getPointAt(track.stopU);
  const mid = stopPoint.x - 0.3, half = 0.56;
  const x0 = mid - half, x1 = mid + half;
  const platZ = STATION_Z + 0.22, platTop = STATION_Y - 0.01;
  batch.add(wall, slab(half, 0.11, 0.05, platTop), { pos: [mid, 0, platZ] });
  batch.add(cream, slab(half + 0.015, 0.125, 0.06, 0.02), { pos: [mid, platTop, platZ] });
  batch.add(gold, new THREE.BoxGeometry(half * 2 - 0.1, 0.01, 0.008), { pos: [mid, platTop - 0.04, platZ + 0.112] });
  batch.add(wall, slab(half - 0.02, 0.05, 0.03, STATION_Y + under - 0.002), { pos: [mid, 0, STATION_Z] });
  // Steps down to the south, at the west end of the platform
  for (let k = 0; k < 3; k++) {
    const h = platTop * (3 - k) / 3;
    batch.add(cream, new THREE.BoxGeometry(0.24, h, 0.08), { pos: [x0 + 0.2, h / 2, platZ + 0.15 + k * 0.08] });
  }
  const canopyY = 0.8, canopyZ = STATION_Z + 0.1;
  for (const x of [x0 + 0.07, x1 - 0.07]) {
    for (const z of [STATION_Z - 0.13, platZ + 0.08]) {
      const foot = z > STATION_Z ? platTop : 0;
      batch.add(porcelain, new THREE.CylinderGeometry(0.016, 0.022, canopyY - foot, 10), { pos: [x, (canopyY + foot) / 2, z] });
      batch.add(gold, new THREE.CylinderGeometry(0.024, 0.018, 0.012, 10), { pos: [x, canopyY - 0.006, z] });
    }
  }
  batch.add(roof, slab(half + 0.08, 0.29, 0.16, 0.04), { pos: [mid, canopyY, canopyZ] });
  batch.add(cream, slab(half + 0.1, 0.31, 0.17, 0.016), { pos: [mid, canopyY + 0.04, canopyZ] });
  batch.add(gold, new THREE.TorusGeometry(0.19, 0.007, 5, 36, Math.PI * 1.55), {
    pos: [mid, canopyY + 0.06, canopyZ], rot: [-Math.PI / 2, 0, 0]
  });
  batch.add(stationRose(), new THREE.SphereGeometry(0.14, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), {
    pos: [mid, canopyY + 0.056, canopyZ], scale: [1, 0.5, 1]
  });
  for (const x of [mid - 0.3, mid + 0.3]) {
    batch.add(light, new THREE.SphereGeometry(0.024, 10, 8), { pos: [x, canopyY - 0.035, platZ - 0.02] });
  }
  batch.flushInto(root);

  // Small cars in the house colours with a cream rim, the lead car with a nose light
  const tangent = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const axesAt = (u: number) => {
    path.getTangentAt(u, tangent);
    right.crossVectors(UP, tangent).normalize();
    up.crossVectors(tangent, right).normalize();
  };
  const bodyY = RIBBON.centre + RIBBON.height / 2 + 0.026;
  const cars = Array.from({ length: 3 }, (_, i) => {
    const car = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = i === 0 ? accent : wall;
    parts.add(cream, new THREE.BoxGeometry(0.09, 0.03, 0.2), { pos: [0, RIBBON.height / 2 + 0.01, 0] });
    parts.add(paint, slab(0.095, 0.12, 0.045, 0.085), { pos: [0, bodyY, 0] });
    parts.add(cream, slab(0.1, 0.125, 0.05, 0.014), { pos: [0, bodyY + 0.085, 0] });
    parts.add(gold, new THREE.BoxGeometry(0.17, 0.008, 0.008), { pos: [0, bodyY + 0.05, 0.121] });
    if (i === 0) parts.add(light, new THREE.SphereGeometry(0.022, 10, 8), { pos: [0, bodyY + 0.05, 0.14] });
    parts.flushInto(car);
    root.add(car);
    return car;
  });

  root.userData.nightLightOffset = new THREE.Vector3(mid, canopyY - 0.1, platZ);
  root.userData.nightLightColor = 0xffd9a8;

  // Ride timing along the real path, measured from the stop
  const timing = rideTiming(track);
  const carSpacing = 0.27 / length;
  const loadTime = 9;
  const cycle = loadTime + timing.lap;
  const offset = (seed % 100) * 0.13;
  let clock = 0;
  const phase = () => (clock + offset) % cycle;
  const gate = {
    boarding: () => phase() < loadTime - 2.5,
    docked: () => phase() < loadTime,
    lap: () => Math.floor((clock + offset) / cycle)
  };
  root.userData.animateRide = (elapsed: number) => {
    clock = elapsed;
    const lead = timing.travelled(Math.max(0, phase() - loadTime));
    cars.forEach((car, index) => {
      const at = ((track.stopU + lead - index * carSpacing) % 1 + 1) % 1;
      path.getPointAt(at, car.position);
      axesAt(at);
      car.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, tangent));
    });
  };
  root.userData.animateRide(0);
  for (const car of cars) {
    addSeat(root, {
      object: car, local: new THREE.Vector3(0, bodyY + 0.05, -0.02), face: new THREE.Vector3(0, 0, 1), pose: 'ride', gate
    });
  }
  return root;
}

interface RideTiming {
  /** Seconds for one lap, stop to stop. */
  lap: number;
  /** Share of the track travelled after `t` seconds of the lap. */
  travelled: (t: number) => number;
}

let cachedTiming: RideTiming | undefined;

/**
 * Speed along the circuit, measured from the stop: a gentle start, an even
 * lift, slowing softly over the summit, then speed from the drop height, and
 * a soft stop at the platform. The lap begins and ends at rest at the same
 * point, so there is no jump between laps.
 */
function rideTiming(track: MoonSpiralTrack): RideTiming {
  if (cachedTiming) return cachedTiming;
  const { path, length, stopU } = track;
  const N = 3000;
  const p = new THREE.Vector3();
  const LIFT = 0.42, CREST = 0.27, DROP = 0.5, START = 0.32, BRAKE = 0.55;
  // Where the summit lies along the lap, in metres from the stop
  const heights: number[] = [];
  for (let i = 0; i <= N; i++) heights.push(path.getPointAt((stopU + i / N) % 1, p).y);
  let summitAt = 0;
  heights.forEach((h, i) => { if (h > heights[summitAt] - 1e-4) summitAt = i; });
  let summitStart = summitAt;
  while (summitStart > 0 && heights[summitStart - 1] > SUMMIT_Y - 0.03) summitStart--;
  const crestFrom = (summitStart / N) * length - 0.5, crestTo = (summitAt / N) * length;
  const softMin = (a: number, b: number) => Math.pow(Math.pow(a, -4) + Math.pow(b, -4), -0.25);
  const speedAt = (d: number, h: number) => {
    const energy = Math.sqrt(CREST * CREST + 2 * DROP * Math.max(0, SUMMIT_Y - h));
    const w = THREE.MathUtils.smoothstep(d, crestFrom, crestTo);
    let v = d < crestTo ? LIFT * (1 - w) + CREST * w : energy;
    v = softMin(v, Math.sqrt(2 * START * Math.max(d, 1e-6)));
    v = softMin(v, Math.sqrt(2 * BRAKE * Math.max(length - d, 1e-6)));
    return v;
  };
  const times = [0];
  const step = length / N;
  for (let i = 1; i <= N; i++) {
    const h = (heights[i - 1] + heights[i]) / 2;
    times.push(times[i - 1] + step / speedAt((i - 0.5) * step, h));
  }
  const lap = times[N];
  cachedTiming = {
    lap,
    travelled: (t: number) => {
      if (t <= 0) return 0;
      if (t >= lap) return 1;
      let lo = 0, hi = N;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (times[m] < t) lo = m; else hi = m;
      }
      return (lo + (t - times[lo]) / (times[hi] - times[lo])) / N;
    }
  };
  return cachedTiming;
}

import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { COASTER_SIDES, coasterCurve, type CoasterPort } from '../coasterNetwork';
import { railStationSides } from '../railNetwork';
import type { RailLine, SeatAnchor } from '../seats';
import { PASTEL, StaticGeometryBatcher, pastelMaterial, sharedLampMaterial, sharedWindowMaterial } from './buildingBuilders';

// ---------------------------------------------------------------------------
// Railway pieces: ballast and sleepers on the ground, an arched viaduct where
// the line runs above it, stations with platform and canopy, and the train.
// Laid out world-aligned inside a root turned by the placement rotation,
// which the scene turns back (like the slides and the coaster).
// ---------------------------------------------------------------------------

const UP = new THREE.Vector3(0, 1, 0);
const GAUGE = 0.085;
const ELEVATED = 0.16;

const ballast = () => pastelMaterial(0xa79fb4);
const sleeper = () => pastelMaterial(0x8a6a5c);
const steel = () => pastelMaterial(0x575370);
const stone = () => pastelMaterial(0xdcc6c9);
const deckStone = () => pastelMaterial(PASTEL.cream);

function part(ctx?: AdjacencyContext): { group: THREE.Group; root: THREE.Group } {
  const root = new THREE.Group();
  root.rotation.y = (ctx?.rotation ?? 0) * Math.PI / 2;
  const group = new THREE.Group();
  group.add(root);
  return { group, root };
}

const tangent = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
const basis = new THREE.Matrix4();
function frameAt(curve: THREE.Curve<THREE.Vector3>, t: number): THREE.Matrix4 {
  curve.getTangentAt(t, tangent);
  right.crossVectors(UP, tangent);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  right.normalize();
  up.crossVectors(tangent, right).normalize();
  return basis.makeBasis(right, up, tangent);
}
function eulerAt(curve: THREE.Curve<THREE.Vector3>, t: number): [number, number, number] {
  const e = new THREE.Euler().setFromRotationMatrix(frameAt(curve, t));
  return [e.x, e.y, e.z];
}

function ports(ctx: AdjacencyContext | undefined, straight: [number, number]): { entry: CoasterPort; exit: CoasterPort } {
  const route = ctx?.railRoute;
  const h = route?.height ?? 0.05;
  const entry = route?.entry ?? {
    side: route?.exit ? (route.exit.side + 2) % 4 : straight[0], height: route?.exit?.height ?? h, slope: 0
  };
  const exit = route?.exit ?? { side: (entry.side + 2) % 4, height: entry.height, slope: 0 };
  return { entry, exit };
}

/** Rails, sleepers and their bed along the curve; piers wherever it runs high. */
function layLine(batch: StaticGeometryBatcher, curve: THREE.Curve<THREE.Vector3>, piers = true, overWater = false): void {
  const steps = 8;
  const length = curve.getLength();
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const p = curve.getPointAt(t);
    const rot = eulerAt(curve, t);
    const high = p.y > ELEVATED;
    const bed = new THREE.Vector3().copy(p).addScaledVector(up, high ? -0.05 : -0.035);
    batch.add(high ? deckStone() : ballast(), new THREE.BoxGeometry(high ? 0.34 : 0.3, high ? 0.05 : 0.03, length / steps + 0.012), {
      pos: bed.toArray(), rot
    });
    if (high) {
      for (const s of [-1, 1]) {
        const rail = p.clone().addScaledVector(right, s * 0.16).addScaledVector(up, 0.0);
        batch.add(stone(), new THREE.BoxGeometry(0.02, 0.05, length / steps + 0.012), { pos: rail.toArray(), rot });
      }
    }
    const tie = p.clone().addScaledVector(up, -0.014);
    batch.add(sleeper(), new THREE.BoxGeometry(0.24, 0.014, 0.035), { pos: tie.toArray(), rot });
  }
  for (const s of [-1, 1]) {
    const points = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      frameAt(curve, t);
      return curve.getPointAt(t).addScaledVector(right, s * GAUGE).addScaledVector(up, 0.004);
    });
    batch.add(steel(), new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 12, 0.011, 5), {});
  }
  if (!piers) return;
  if (overWater) {
    // Free span over the river: a shallow girder arch, nothing in the water
    for (const s of [-1, 1]) {
      const points = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        frameAt(curve, t);
        return curve.getPointAt(t).addScaledVector(right, s * 0.16).addScaledVector(up, -0.08 - 0.06 * Math.sin(Math.PI * t));
      });
      batch.add(stone(), new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 8, 0.018, 5), {});
    }
    return;
  }
  const mid = curve.getPointAt(0.5);
  if (mid.y > ELEVATED) {
    // Viaduct pier with a little cap and a footing
    const rot = eulerAt(curve, 0.5);
    const h = mid.y - 0.075;
    batch.add(stone(), new THREE.BoxGeometry(0.22, h, 0.12), { pos: [mid.x, h / 2, mid.z], rot: [0, rot[1], 0] });
    batch.add(deckStone(), new THREE.BoxGeometry(0.3, 0.03, 0.17), { pos: [mid.x, h - 0.01, mid.z], rot: [0, rot[1], 0] });
    batch.add(stone(), new THREE.BoxGeometry(0.28, 0.04, 0.18), { pos: [mid.x, 0.02, mid.z], rot: [0, rot[1], 0] });
  }
}

export function buildRailTrack(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const { group, root } = part(ctx);
  const batch = new StaticGeometryBatcher();
  const { entry, exit } = ports(ctx, [3, 1]);
  const curve = coasterCurve(entry, exit);
  layLine(batch, curve, true, Boolean(ctx?.onWater));
  // Buffer stop at an open end
  const route = ctx?.railRoute;
  for (const [port, missing] of [[entry, !route?.entry], [exit, !route?.exit]] as const) {
    if (!missing || !route) continue;
    const [dx, dz] = COASTER_SIDES[port.side];
    const y = port.height;
    batch.add(pastelMaterial(PASTEL.coral), new THREE.BoxGeometry(dz ? 0.24 : 0.05, 0.07, dz ? 0.05 : 0.24), {
      pos: [dx * 0.42, y + 0.04, dz * 0.42]
    });
    if (seed % 2 === 0) batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.018, 8, 6), { pos: [dx * 0.42, y + 0.09, dz * 0.42] });
  }
  batch.flushInto(root);
  return group;
}

const DWELL = 8;
/** Climbing in stops this long before departure. */
const LAST_CALL = 3.5;
const SPEED = 0.9;
const CAR_GAP = 0.36;

export function buildRailStation(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const { group, root } = part(ctx);
  const batch = new StaticGeometryBatcher();
  const rotation = ctx?.rotation ?? 0;
  const { entry, exit } = ports(ctx, railStationSides(rotation));
  const curve = coasterCurve(entry, exit);
  layLine(batch, curve, false);
  const deckY = (ctx?.railRoute?.height ?? 0.05) - 0.015;

  // Platform along the front side, canopy on slim posts, a clock and a bench
  const [fx, fz] = COASTER_SIDES[(2 + rotation) % 4];
  const at = (along: number, out: number, y: number): [number, number, number] =>
    [fz !== 0 ? along : fx * out, y, fx !== 0 ? along : fz * out];
  const size = (wAlong: number, h: number, dOut: number): [number, number, number] =>
    fx !== 0 ? [dOut, h, wAlong] : [wAlong, h, dOut];
  const platform = pastelMaterial(0xe8d8c8), trim = pastelMaterial(0x6d5f86);
  const raised = deckY > ELEVATED;
  const length = raised ? 0.68 : 1;
  const centre = raised ? -0.16 : 0;
  batch.add(platform, new THREE.BoxGeometry(...size(length, deckY, 0.3)), { pos: at(centre, 0.33, deckY / 2) });
  batch.add(pastelMaterial(0xf2e3a8), new THREE.BoxGeometry(...size(length, 0.006, 0.03)), { pos: at(centre, 0.2, deckY + 0.003) });
  if (raised) {
    // Stairs down from a raised platform
    for (let k = 0; k < 4; k++) {
      const h = deckY * (4 - k) / 4;
      batch.add(platform, new THREE.BoxGeometry(...size(0.08, h, 0.26)), { pos: at(0.22 + k * 0.08, 0.35, h / 2) });
    }
  }
  for (const along of [-0.36, 0.36]) {
    batch.add(trim, new THREE.BoxGeometry(0.025, 0.42, 0.025), { pos: at(along, 0.4, deckY + 0.21) });
  }
  batch.add(pastelMaterial(PASTEL.mint), new THREE.BoxGeometry(...size(1.04, 0.035, 0.46)), { pos: at(0, 0.3, deckY + 0.43) });
  batch.add(trim, new THREE.BoxGeometry(...size(1.06, 0.02, 0.48)), { pos: at(0, 0.3, deckY + 0.405) });
  batch.add(sharedLampMaterial, new THREE.BoxGeometry(...size(0.6, 0.01, 0.02)), { pos: at(0, 0.3, deckY + 0.39) });
  // Clock without numbers hanging from the canopy
  batch.add(trim, new THREE.CylinderGeometry(0.004, 0.004, 0.06, 5), { pos: at(0, 0.24, deckY + 0.37) });
  const face = new THREE.CylinderGeometry(0.05, 0.05, 0.02, 18);
  face.rotateX(Math.PI / 2);
  if (fx !== 0) face.rotateY(Math.PI / 2);
  batch.add(pastelMaterial(0xfdf6e8), face, { pos: at(0, 0.24, deckY + 0.3) });
  // Bench
  batch.add(pastelMaterial(PASTEL.rose), new THREE.BoxGeometry(...size(0.24, 0.02, 0.07)), { pos: at(-0.12, 0.42, deckY + 0.05) });
  batch.add(pastelMaterial(PASTEL.rose), new THREE.BoxGeometry(...size(0.24, 0.06, 0.015)), { pos: at(-0.12, 0.46, deckY + 0.08) });
  batch.flushInto(root);

  const train = ctx?.railRoute?.train;
  if (!train) return group;

  // The train belongs to the first station of its line and runs the whole line
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (const seg of train.segments) path.add(coasterCurve(seg.entry, seg.exit, new THREE.Vector3(seg.dx, seg.dy, seg.dz)));
  const total = path.getLength();
  const lengths = path.getCurveLengths();
  const stopAt = (index: number) => (index > 0 ? lengths[index - 1] : 0) + (lengths[index] - (index > 0 ? lengths[index - 1] : 0)) / 2;
  const stops = train.stops.map(stopAt);
  if (!stops.length) return group;

  // Legs from stop to stop: round the loop, or out and back along an open line
  const legs: { from: number; to: number; time: number; stop: number }[] = [];
  if (train.closed) {
    stops.forEach((from, i) => {
      let to = stops[(i + 1) % stops.length];
      if (to <= from) to += total;
      legs.push({ from, to, time: 0, stop: i });
    });
  } else {
    for (let i = 0; i + 1 < stops.length; i++) legs.push({ from: stops[i], to: stops[i + 1], time: 0, stop: i });
    for (let i = stops.length - 1; i > 0; i--) legs.push({ from: stops[i], to: stops[i - 1], time: 0, stop: i });
  }
  for (const leg of legs) leg.time = Math.max(2.5, Math.abs(leg.to - leg.from) / SPEED * 1.35);
  const cycle = legs.reduce((sum, leg) => sum + DWELL + leg.time, 0);

  const palette = [[PASTEL.coral, PASTEL.cream], [PASTEL.mint, PASTEL.rose], [PASTEL.lilac, PASTEL.mustard]][seed % 3];
  const cars = Array.from({ length: 3 }, (_, i) => {
    const car = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const body = pastelMaterial(i === 0 ? palette[0] : palette[1]);
    parts.add(pastelMaterial(0x4a4560), new THREE.BoxGeometry(0.15, 0.03, 0.3), { pos: [0, 0.03, 0] });
    if (i === 0) {
      // Little engine with a cab, a rounded nose and a headlamp
      parts.add(body, new THREE.BoxGeometry(0.17, 0.13, 0.26), { pos: [0, 0.11, -0.02] });
      parts.add(pastelMaterial(palette[0]), new THREE.BoxGeometry(0.18, 0.02, 0.27), { pos: [0, 0.185, -0.02] });
      for (const s of [-1, 1]) {
        parts.add(sharedWindowMaterial, new THREE.BoxGeometry(0.004, 0.045, 0.1), { pos: [s * 0.086, 0.13, -0.07] });
      }
      const nose = new THREE.CylinderGeometry(0.085, 0.085, 0.13, 14, 1, false, 0, Math.PI);
      nose.rotateY(Math.PI / 2);
      parts.add(body, nose, { pos: [0, 0.11, 0.11] });
      parts.add(sharedLampMaterial, new THREE.SphereGeometry(0.018, 8, 6), { pos: [0, 0.12, 0.19] });
    } else {
      // Open coach: low sides so the riders show, a canopy on four slim posts
      parts.add(body, new THREE.BoxGeometry(0.17, 0.02, 0.31), { pos: [0, 0.055, 0] });
      for (const s of [-1, 1]) {
        parts.add(body, new THREE.BoxGeometry(0.012, 0.06, 0.31), { pos: [s * 0.08, 0.09, 0] });
        parts.add(body, new THREE.BoxGeometry(0.17, 0.06, 0.012), { pos: [0, 0.09, s * 0.15] });
        for (const e of [-1, 1]) {
          parts.add(pastelMaterial(0x6d5f86), new THREE.BoxGeometry(0.01, 0.17, 0.01), { pos: [s * 0.078, 0.2, e * 0.145] });
        }
      }
      parts.add(pastelMaterial(palette[0]), new THREE.BoxGeometry(0.19, 0.018, 0.33), { pos: [0, 0.29, 0] });
      parts.add(sharedLampMaterial, new THREE.SphereGeometry(0.012, 6, 5), { pos: [0, 0.272, 0] });
    }
    parts.flushInto(car);
    root.add(car);
    return car;
  });

  const flip = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
  const place = (s: number, backwards: boolean) => {
    cars.forEach((car, i) => {
      let d = s + (backwards ? 1 : -1) * i * CAR_GAP;
      d = train.closed ? ((d % total) + total) % total : Math.min(total, Math.max(0, d));
      const u = d / total;
      path.getPointAt(u, car.position);
      car.quaternion.setFromRotationMatrix(frameAt(path, u));
      if (backwards) car.quaternion.multiply(flip);
    });
  };
  const ease = (x: number) => x * x * (3 - 2 * x);
  const offset = (seed % 53) * 0.7;
  // Where the timetable stands: which leg, and whether the train still waits at its start
  let stopNow = -1, dwellLeft = 0, arrivals = 0;
  group.userData.animateRide = (elapsed: number) => {
    const run = elapsed + offset;
    let t = (run % cycle + cycle) % cycle;
    const round = Math.floor(run / cycle);
    for (let k = 0; k < legs.length; k++) {
      const leg = legs[k];
      const backwards = leg.to < leg.from;
      arrivals = round * legs.length + k;
      if (t < DWELL) {
        stopNow = leg.stop;
        dwellLeft = DWELL - t;
        return place(leg.from, backwards);
      }
      t -= DWELL;
      stopNow = -1;
      if (t < leg.time) return place(leg.from + (leg.to - leg.from) * ease(t / leg.time), backwards);
      t -= leg.time;
    }
  };
  group.userData.animateRide(0);

  // Four seats in each open coach, facing the way it runs
  const seats: SeatAnchor[] = cars.slice(1).flatMap(car => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([s, row]) => ({
    object: car,
    local: new THREE.Vector3(s * 0.04, 0.095, row * 0.07),
    face: new THREE.Vector3(0, 0, 1),
    pose: 'ride' as const
  })));
  const line: RailLine = {
    stations: train.stations,
    at: stops,
    closed: train.closed,
    length: total,
    seats,
    docked: () => stopNow,
    boarding: () => (dwellLeft > LAST_CALL ? stopNow : -1),
    arrivals: () => arrivals
  };
  group.userData.railLine = line;
  return group;
}

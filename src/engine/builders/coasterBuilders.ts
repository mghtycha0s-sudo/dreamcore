import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { COASTER_SIDES, LOOP_RADIUS, coasterCurve, isLoopPiece, loopRight, stationSides, type CoasterPort } from '../coasterNetwork';
import { addSeat } from '../seats';
import {
  ARCH_FOOT, ARCH_PORCELAIN, addGateArch, addRibbon, addSlimPost, archFits, ribbonMaterials, ribbonUnderside,
  type RibbonSize, type TrackFrame
} from './surreal/coasterRibbon';
import { satin, stoneOf } from './surreal/mysticKit';
import { PASTEL, StaticGeometryBatcher, pastelMaterial, sharedLampMaterial } from './buildingBuilders';

// ---------------------------------------------------------------------------
// Free-build roller coaster: track tiles and the station with its train.
// Geometry is laid out world-aligned inside a root turned by the placement
// rotation, which the scene turns back (same trick as the water slides).
// ---------------------------------------------------------------------------

const UP = new THREE.Vector3(0, 1, 0);
const PALETTES = [
  [0xe75d50, 0x74c9c4, 0xffa43e],
  [0xe981b9, 0x33396b, 0x74c9c4],
  [0xffa43e, 0xb7a6eb, 0xe75d50]
] as const;
const NAVY = 0x33396b;
const lacquerCache = new Map<number, THREE.MeshPhysicalMaterial>();

function lacquer(color: number): THREE.MeshPhysicalMaterial {
  let material = lacquerCache.get(color);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 0.75, clearcoatRoughness: 0.24 });
    lacquerCache.set(color, material);
  }
  return material;
}

function part(ctx?: AdjacencyContext): { group: THREE.Group; root: THREE.Group } {
  const root = new THREE.Group();
  root.rotation.y = (ctx?.rotation ?? 0) * Math.PI / 2;
  const group = new THREE.Group();
  group.add(root);
  return { group, root };
}

const tangent = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
const basis = new THREE.Matrix4();
/** Rail frame at t; on a loop the sideways axis stays fixed so the track turns over. */
function frameAt(curve: THREE.Curve<THREE.Vector3>, t: number, fixedRight?: THREE.Vector3): THREE.Matrix4 {
  curve.getTangentAt(t, tangent);
  if (fixedRight) right.copy(fixedRight);
  else right.crossVectors(UP, tangent);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  right.normalize();
  up.crossVectors(tangent, right).normalize();
  return basis.makeBasis(right, up, tangent);
}

function beam(batch: StaticGeometryBatcher, mat: THREE.Material, from: THREE.Vector3, to: THREE.Vector3, radius: number): void {
  const delta = to.clone().sub(from);
  const rot = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize()));
  batch.add(mat, new THREE.CylinderGeometry(radius, radius, delta.length(), 7), {
    pos: from.clone().lerp(to, 0.5).toArray(), rot: [rot.x, rot.y, rot.z]
  });
}

/** Schienenband on the track tiles (station design „ribbon“): its pale edge stays just under the cars (their floor is 0.0075 up). */
export const TILE_RIBBON: RibbonSize = { width: 0.16, height: 0.05, centre: -0.028, capWidth: 0.148, capHeight: 0.012 };
/** Supports under track higher than this (above the tile base) become gate arches, as the A-frames did. */
export const TILE_ARCH_FROM = 0.75;

/**
 * Schienenband track (station design „ribbon“): one continuous rosé band with a pale upper edge
 * (satin), on a slim porcelain gate arch where the track is high and a slim
 * porcelain post where it is low. Returns the top of the arch opening, if any,
 * so a lamp can hang inside it.
 */
function laytrack(
  batch: StaticGeometryBatcher, curve: THREE.Curve<THREE.Vector3>, seed: number, supports: number[], fixedRight?: THREE.Vector3,
  ribbon = false
): number | undefined {
  if (!ribbon) {
    ORIGINAL_laytrack(batch, curve, seed, supports, fixedRight);
    return undefined;
  }
  const frame: TrackFrame = (u, point, tan, side) => {
    curve.getPointAt(u, point);
    frameAt(curve, u, fixedRight);
    tan.copy(tangent);
    side.copy(right);
  };
  addRibbon(batch, ribbonMaterials(seed), frame, TILE_RIBBON, fixedRight ? 72 : 20, false);
  const under = ribbonUnderside(TILE_RIBBON);
  let archTop: number | undefined;
  for (const t of supports) {
    const p = curve.getPointAt(t);
    if (p.y < 0.12) continue;
    frameAt(curve, t);
    const across = right.clone();
    const seat = p.clone().addScaledVector(up, under + 0.012);
    if (p.y > TILE_ARCH_FROM && archFits(seat.y)) {
      archTop = addGateArch(batch, seat.x, seat.z, 0, seat.y, across);
    } else {
      const top = p.clone().addScaledVector(up, under + 0.004);
      addSlimPost(batch, top.x, top.z, 0, top.y);
    }
  }
  return archTop;
}

/**
 * The previous track (before section 40 of optik-aenderungen.md): two lacquer
 * rails, a spine, sleepers and (where the track is high) supports down to the
 * ground; A-frames above 0.75. Still drawn in the "Original" view.
 */
export function ORIGINAL_laytrack(
  batch: StaticGeometryBatcher, curve: THREE.Curve<THREE.Vector3>, seed: number, supports: number[], fixedRight?: THREE.Vector3
): void {
  const [railColor, supportColor] = PALETTES[seed % PALETTES.length];
  const rail = lacquer(railColor), support = lacquer(supportColor), foot = pastelMaterial(NAVY);
  const steps = fixedRight ? 56 : 18;
  for (const offset of [-0.075, 0.075]) {
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      frameAt(curve, t, fixedRight);
      return curve.getPointAt(t).addScaledVector(right, offset);
    });
    batch.add(rail, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, 0.018, 6), {});
  }
  const spine = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    frameAt(curve, t, fixedRight);
    return curve.getPointAt(t).addScaledVector(up, -0.055);
  });
  batch.add(support, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spine), steps, 0.026, 6), {});
  const sleepers = fixedRight ? 16 : 6;
  for (let i = 0; i < sleepers; i++) {
    const t = (i + 0.5) / sleepers;
    const p = curve.getPointAt(t);
    const r = new THREE.Euler().setFromRotationMatrix(frameAt(curve, t, fixedRight));
    batch.add(rail, new THREE.BoxGeometry(0.19, 0.018, 0.03), { pos: [p.x, p.y - 0.02, p.z], rot: [r.x, r.y, r.z] });
  }
  for (const t of supports) {
    const p = curve.getPointAt(t);
    if (p.y < 0.12) continue;
    frameAt(curve, t);
    const top = p.clone().addScaledVector(up, -0.07);
    if (p.y > 0.75) {
      // A-frame on tall stretches
      for (const sign of [-1, 1]) {
        const ground = p.clone().addScaledVector(right, sign * 0.2);
        ground.y = 0.03;
        beam(batch, support, ground, top, 0.022);
        batch.add(foot, new THREE.CylinderGeometry(0.05, 0.065, 0.06, 10), { pos: ground.toArray() });
      }
      const mid = top.clone();
      mid.y = top.y * 0.45;
      beam(batch, support, mid.clone().addScaledVector(right, -0.11), mid.clone().addScaledVector(right, 0.11), 0.012);
    } else {
      const ground = new THREE.Vector3(top.x, 0.03, top.z);
      beam(batch, support, ground, top, 0.026);
      batch.add(foot, new THREE.CylinderGeometry(0.055, 0.07, 0.06, 10), { pos: ground.toArray() });
    }
  }
}

function fallbackPorts(ctx: AdjacencyContext | undefined, defaultSides: [number, number], height: number) {
  const route = ctx?.coasterRoute;
  const entry: CoasterPort = route?.entry ?? {
    side: route?.exit ? (route.exit.side + 2) % 4 : defaultSides[0], height: route?.exit?.height ?? height, slope: route?.exit?.slope ?? 0
  };
  const exit: CoasterPort = route?.exit ?? {
    side: route?.entry ? (route.entry.side + 2) % 4 : defaultSides[1], height: entry.height, slope: entry.slope
  };
  return { entry, exit };
}

export function buildCoasterTrack(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const { group, root } = part(ctx);
  const batch = new StaticGeometryBatcher();
  const route = ctx?.coasterRoute;
  const { entry, exit } = fallbackPorts(ctx, stationSides(ctx?.rotation ?? 0), route?.height ?? 0.16);
  const curve = coasterCurve(entry, exit);
  const archTop = laytrack(batch, curve, route?.seed ?? seed, [0.5], undefined, route?.ribbon);
  if (seed % 4 === 0) {
    const p = curve.getPointAt(0.5);
    // Under a gate arch the lamp hangs inside the opening
    const y = archTop !== undefined ? archTop - 0.045 : p.y - 0.11;
    if (p.y > 0.3) batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.03, 8, 6), { pos: [p.x, y, p.z] });
  }
  batch.flushInto(root);
  return group;
}

export function buildCoasterLoop(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const { group, root } = part(ctx);
  const batch = new StaticGeometryBatcher();
  const route = ctx?.coasterRoute;
  const { entry, exit } = fallbackPorts(ctx, stationSides(ctx?.rotation ?? 0), route?.height ?? 0.2);
  const loop = isLoopPiece(entry, exit);
  const curve = coasterCurve(entry, exit, undefined, true);
  const side = loop ? loopRight(entry.side) : undefined;
  laytrack(batch, curve, route?.seed ?? seed, loop ? [] : [0.5], side, route?.ribbon);
  if (side) {
    // Two leaning towers hold the loop at its widest point and its crown
    // Same towers in both views; in Surreal-Test in the porcelain of the gate arches
    const surreal = Boolean(route?.ribbon);
    const support = surreal ? satin(ARCH_PORCELAIN) : lacquer(PALETTES[(route?.seed ?? seed) % PALETTES.length][1]);
    const footMat = surreal ? stoneOf(ARCH_FOOT) : pastelMaterial(NAVY);
    const top = curve.getPointAt(0.5);
    for (const sign of [-1, 1]) {
      const foot = top.clone().addScaledVector(side, sign * 0.36);
      foot.y = 0.03;
      beam(batch, support, foot, top.clone().addScaledVector(side, sign * 0.1).setY(top.y + 0.05), 0.022);
      batch.add(footMat, new THREE.CylinderGeometry(0.05, 0.065, 0.06, 10), { pos: foot.toArray() });
    }
    batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.035, 10, 8), { pos: [top.x, top.y + LOOP_RADIUS * 0.15 + 0.06, top.z] });
  }
  batch.flushInto(root);
  return group;
}

const LOAD_TIME = 9;
const CAR_GAP = 0.27;

export function buildCoasterStation(seed: number, _level: number, ctx?: AdjacencyContext, ribbon = false): THREE.Group {
  const { group, root } = part(ctx);
  const batch = new StaticGeometryBatcher();
  const route = ctx?.coasterRoute;
  const rotation = ctx?.rotation ?? 0;
  const palette = PALETTES[(route?.seed ?? seed) % PALETTES.length];
  const { entry, exit } = fallbackPorts(ctx, stationSides(rotation), route?.height ?? 0.16);
  const curve = coasterCurve(entry, exit);
  laytrack(batch, curve, route?.seed ?? seed, [], undefined, ribbon || route?.ribbon);

  // Platform on the front side, roof over track and platform
  const front = (2 + rotation) % 4;
  const [fx, fz] = COASTER_SIDES[front];
  const along = (a: number, out: number, y: number): [number, number, number] =>
    [fz !== 0 ? a : fx * out, y, fx !== 0 ? a : fz * out];
  const size = (wAlong: number, h: number, dOut: number): [number, number, number] =>
    fx !== 0 ? [dOut, h, wAlong] : [wAlong, h, dOut];
  const deck = pastelMaterial(PASTEL.cream), roof = lacquer(palette[0]), post = pastelMaterial(NAVY);
  batch.add(deck, new THREE.BoxGeometry(...size(0.96, 0.1, 0.34)), { pos: along(0, 0.31, 0.05) });
  batch.add(pastelMaterial(0xd9c4e8), new THREE.BoxGeometry(...size(0.96, 0.012, 0.04)), { pos: along(0, 0.16, 0.104) });
  batch.add(post, new THREE.BoxGeometry(...size(0.96, 0.05, 0.02)), { pos: along(0, -0.44, 0.13) });
  for (const a of [-0.44, 0.44]) {
    for (const out of [-0.44, 0.44]) batch.add(post, new THREE.BoxGeometry(0.035, 0.66, 0.035), { pos: along(a, out, 0.33) });
    batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.03, 8, 6), { pos: along(a * 0.8, 0.36, 0.6) });
  }
  batch.add(roof, new THREE.BoxGeometry(...size(1.02, 0.05, 1.02)), { pos: along(0, 0, 0.68) });
  batch.add(lacquer(palette[2]), new THREE.BoxGeometry(...size(1.04, 0.11, 0.05)), { pos: along(0, 0.5, 0.74) });
  batch.add(lacquer(PASTEL.cream), new THREE.BoxGeometry(...size(0.7, 0.13, 0.7)), { pos: along(0, 0, 0.765) });
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.04, 10, 8), { pos: along(0, 0, 0.86) });
  batch.flushInto(root);

  // The train
  const cars = Array.from({ length: 3 }, (_, i) => {
    const car = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = lacquer(palette[i === 0 ? 0 : 2]);
    parts.add(paint, new THREE.BoxGeometry(0.19, 0.085, 0.24), { pos: [0, 0.05, 0] });
    parts.add(pastelMaterial(NAVY), new THREE.BoxGeometry(0.14, 0.03, 0.2), { pos: [0, 0.1, 0] });
    parts.add(paint, new THREE.BoxGeometry(0.17, 0.07, 0.03), { pos: [0, 0.12, 0.1] });
    parts.add(paint, new THREE.BoxGeometry(0.17, 0.05, 0.03), { pos: [0, 0.11, -0.01] });
    if (i === 0) parts.add(sharedLampMaterial, new THREE.SphereGeometry(0.022, 8, 6), { pos: [0, 0.08, 0.13] });
    parts.flushInto(car);
    root.add(car);
    return car;
  });

  const circuit = route?.circuit;
  if (!circuit) {
    // Parked until the circuit is closed
    cars.forEach((car, i) => {
      const t = Math.max(0, 0.8 - i * CAR_GAP);
      car.position.copy(curve.getPointAt(t));
      car.quaternion.setFromRotationMatrix(frameAt(curve, t));
    });
    return group;
  }

  const path = new THREE.CurvePath<THREE.Vector3>();
  for (const seg of circuit) path.add(coasterCurve(seg.entry, seg.exit, new THREE.Vector3(seg.dx, seg.dy, seg.dz), seg.loop));
  const rights = circuit.map(seg => seg.loop && isLoopPiece(seg.entry, seg.exit) ? loopRight(seg.entry.side) : undefined);
  const total = path.getLength();
  const lengths = path.getCurveLengths();
  const segmentAt = (s: number) => {
    const i = lengths.findIndex(l => l >= s);
    return i < 0 ? lengths.length - 1 : i;
  };
  const docked = lengths[0] * 0.85;
  let peak = 0;
  const samples = Math.max(80, Math.ceil(total * 14));
  for (let k = 0; k <= samples; k++) peak = Math.max(peak, path.getPointAt(k / samples).y);
  const liftEnd = route?.liftEnd ?? 0;
  // Time to travel each step from the docked spot once round
  const times = [0];
  for (let k = 1; k <= samples; k++) {
    const s = (docked + (k - 0.5) / samples * total) % total;
    const seg = segmentAt(s);
    const y = path.getPointAt(s / total).y;
    let speed = 0.5 + 0.95 * Math.sqrt(Math.max(0, peak - y));
    if (seg === 0) speed = 0.35;
    else if (seg <= liftEnd) speed = 0.42;
    else if (seg === circuit.length - 1) speed = Math.min(speed, 0.55);
    times.push(times[k - 1] + total / samples / speed);
  }
  const rideTime = times[samples];
  const cycle = LOAD_TIME + rideTime;
  const offset = (seed % 97) * 0.37;
  let clock = 0;
  const phase = () => ((clock + offset) % cycle + cycle) % cycle;
  const gate = {
    boarding: () => phase() < LOAD_TIME - 2.5,
    docked: () => phase() < LOAD_TIME,
    lap: () => Math.floor((clock + offset) / cycle)
  };

  const place = (s: number) => {
    cars.forEach((car, i) => {
      const u = (((s - i * CAR_GAP) % total) + total) % total / total;
      path.getPointAt(u, car.position);
      car.quaternion.setFromRotationMatrix(frameAt(path, u, rights[segmentAt(u * total)]));
    });
  };
  const update = (elapsed: number) => {
    clock = elapsed;
    const c = phase();
    if (c < LOAD_TIME) return place(docked);
    const t = c - LOAD_TIME;
    let k = times.findIndex(time => time >= t);
    if (k < 1) k = 1;
    const f = (k - 1 + (t - times[k - 1]) / Math.max(1e-6, times[k] - times[k - 1])) / samples;
    place(docked + f * total);
  };
  group.userData.animateRide = update;
  update(0);

  for (const car of cars) {
    for (const z of [0.05, -0.06]) {
      addSeat(group, { object: car, local: new THREE.Vector3(0, 0.1, z), face: new THREE.Vector3(0, 0, 1), pose: 'ride', gate });
    }
  }
  return group;
}

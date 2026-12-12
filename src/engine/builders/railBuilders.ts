import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { COASTER_SIDES, type CoasterPort } from '../coasterNetwork';
import { RailCurve, railStationSides } from '../railNetwork';
import type { RailSound } from '../AudioManager';
import type { RailLine, SeatAnchor } from '../seats';
import { surrealMode } from '../surrealFlag';
import { PASTEL, PAVING_HEIGHT, StaticGeometryBatcher, dreamFxUniforms, pastelMaterial, sharedLampMaterial, spillMaterial } from './buildingBuilders';
import { addPaving } from './dreamPathBuilder';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  addMoonArcade, addMoonClock, moonStone,
  STATION_EAVE, addStationArcade, addStationClockTower, addStationColumn, addStationGableTrim, addStationLantern,
  stationBrass, stationCream, stationFrame, stationGable, stationGlazing, stationLilac, stationRose, stationRoofHeight,
  stationScallops, stationStone, stationVault
} from './stationArchitecture';

// ---------------------------------------------------------------------------
// Railway pieces: ballast and sleepers on the ground, an arched viaduct where
// the line runs above it, stations with platform and canopy, and the train.
// Laid out world-aligned inside a root turned by the placement rotation,
// which the scene turns back (like the slides and the coaster).
// ---------------------------------------------------------------------------

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const GAUGE = 0.085;
const ELEVATED = 0.16;

// Surreal-Test: rose-grey bed, taupe-rose sleepers, champagne rails
const ORIGINAL_BALLAST_COLOR = 0x90878d;
const SURREAL_BALLAST_COLOR = 0xcdb9b8;
const ORIGINAL_SLEEPER_COLOR = 0x74625d;
const SURREAL_SLEEPER_COLOR = 0xb99297;
const ORIGINAL_RAIL_COLOR = 0x777180;
const SURREAL_RAIL_COLOR = 0xf2cfb4;
const ORIGINAL_BUFFER_STOP_COLOR = 0x8b625d;
const SURREAL_BUFFER_STOP_COLOR = 0xd59a9e;
const ballast = () => pastelMaterial(surrealMode() ? SURREAL_BALLAST_COLOR : ORIGINAL_BALLAST_COLOR);
const sleeper = () => pastelMaterial(surrealMode() ? SURREAL_SLEEPER_COLOR : ORIGINAL_SLEEPER_COLOR);
const steel = () => pastelMaterial(surrealMode() ? SURREAL_RAIL_COLOR : ORIGINAL_RAIL_COLOR);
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
  return ctx?.railRoute ?? {
    entry: { side: straight[0], height: 0.05, slope: 0 },
    exit: { side: straight[1], height: 0.05, slope: 0 }
  };
}

/** Rails, sleepers and their bed along the curve; piers wherever it runs high. */
function layLine(batch: StaticGeometryBatcher, curve: THREE.Curve<THREE.Vector3>, piers = true, overWater = false): void {
  const steps = 9;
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

/**
 * Level crossing (Bahnübergang): the footpath's paving runs on under the rails,
 * which sit in pale infill panels between striped edges and four little posts.
 * Where the line climbs onto a viaduct it passes over the path instead.
 */
function layCrossing(batch: StaticGeometryBatcher, curve: THREE.Curve<THREE.Vector3>, entry: CoasterPort, exit: CoasterPort,
  seed: number, pathSides: number, group: THREE.Group): void {
  const alongX = entry.side % 2 === 1;
  const axis = (1 << entry.side) | (1 << exit.side);
  // Kerbs only where the path ends at the tile edge; the rails leave through the other two
  addPaving(batch, axis | (pathSides & ~axis), seed);
  layLine(batch, curve, false);
  if (curve.getPointAt(0.5).y > ELEVATED) return;
  const at = (a: number, p: number, y: number): [number, number, number] => alongX ? [a, y, p] : [p, y, a];
  const size = (la: number, h: number, lp: number): [number, number, number] => alongX ? [la, h, lp] : [lp, h, la];
  const level = Math.abs(exit.height - entry.height) < 0.04;
  const panel = pastelMaterial(0xb9a9ae);
  if (level) {
    // Infill between and beside the rails, level with the railheads' feet
    const y = PAVING_HEIGHT + 0.0075;
    for (const [p, width] of [[0, 0.134], [-0.133, 0.07], [0.133, 0.07]]) {
      batch.add(panel, new THREE.BoxGeometry(...size(1, 0.015, width)), { pos: at(0, p, y) });
    }
  }
  // Warning stripes along both edges where the rails cross the paving
  for (const end of [-1, 1]) {
    [0.25, 0.35, 0.45].forEach((p, k) => {
      for (const s of [-1, 1]) {
        batch.add(pastelMaterial((k + (end > 0 ? 1 : 0)) % 2 ? 0xf1907e : PASTEL.cream),
          new THREE.BoxGeometry(...size(0.06, 0.006, 0.1)), { pos: at(end * 0.47, s * p, PAVING_HEIGHT + 0.003) });
      }
    });
  }
  // Four crossing posts at the corners, cream with a coral band and a glowing cap
  for (const a of [-0.39, 0.39]) {
    for (const p of [-0.25, 0.25]) {
      batch.addRepeated(pastelMaterial(PASTEL.cream), new THREE.CylinderGeometry(0.018, 0.022, 0.2, 8), { pos: at(a, p, PAVING_HEIGHT + 0.1) });
      batch.addRepeated(pastelMaterial(0xf1907e), new THREE.CylinderGeometry(0.0195, 0.0195, 0.045, 8), { pos: at(a, p, PAVING_HEIGHT + 0.13) });
      batch.addRepeated(sharedLampMaterial, new THREE.SphereGeometry(0.02, 8, 6), { pos: at(a, p, PAVING_HEIGHT + 0.215) });
    }
  }
  group.userData.nightLightOffset = new THREE.Vector3(0, 0.25, 0);
  group.userData.nightLightColor = 0xffc08a;
  group.userData.nightLightPriority = 0.5;
}

export function buildRailTrack(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const { group, root } = part(ctx);
  const batch = new StaticGeometryBatcher();
  const { entry, exit } = ports(ctx, [3, 1]);
  const curve = new RailCurve(entry, exit);
  if (ctx?.railCrossing) {
    layCrossing(batch, curve, entry, exit, seed, ctx.pathConnectMask, group);
    batch.flushInto(root);
    return group;
  }
  layLine(batch, curve, true, Boolean(ctx?.onWater));
  // Buffer stop at an open end
  const route = ctx?.railRoute;
  for (const [port, missing] of [[entry, route?.openEntry], [exit, route?.openExit]] as const) {
    if (!missing || !route) continue;
    const t = port === entry ? 0.06 : 0.94;
    const p = curve.getPointAt(t);
    batch.add(pastelMaterial(surrealMode() ? SURREAL_BUFFER_STOP_COLOR : ORIGINAL_BUFFER_STOP_COLOR), new THREE.BoxGeometry(0.24, 0.07, 0.035), {
      pos: [p.x, p.y + 0.04, p.z], rot: eulerAt(curve, t)
    });
    if (seed % 2 === 0) batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.018, 8, 6), { pos: [p.x, p.y + 0.09, p.z] });
  }
  batch.flushInto(root);
  return group;
}

// Train: body and roof per variant, then underframe and wheels, floor and benches, side stripe
const ORIGINAL_TRAIN_PALETTES = [[0x576a63, 0x87938b], [0x625e70, 0x99909e], [0x705952, 0x9b827a]] as const;
const SURREAL_TRAIN_PALETTES = [[0xffc4cb, 0xfff3e4], [0xfff1de, 0xfac9c6], [0xffbfa6, 0xfff1df]] as const;
const ORIGINAL_TRAIN_METAL_COLOR = 0x443f49;
const SURREAL_TRAIN_METAL_COLOR = 0xd5a5a6;
const ORIGINAL_TRAIN_WOOD_COLOR = 0xa68569;
const SURREAL_TRAIN_WOOD_COLOR = 0xe8c6ab;
const ORIGINAL_TRAIN_TRIM_COLOR = 0xb69b72;
const SURREAL_TRAIN_TRIM_COLOR = 0xe2a78f;
// Roof of the open cars and height of their seats. Surreal-Test clears the riders' heads
// (top at seat + 0.23); a higher roof would hit the valance of the small station canopy.
const ORIGINAL_TRAIN_ROOF_Y = 0.281;
const SURREAL_TRAIN_ROOF_Y = 0.315;
const ORIGINAL_TRAIN_SEAT_Y = 0.096;
const SURREAL_TRAIN_SEAT_Y = 0.086;

const DWELL = 8;
/** Climbing in stops this long before departure. */
const LAST_CALL = 3.5;
const SPEED = 0.9;
const CAR_SPACING = 0.345;
const HALF_CAR = 0.15;
const warmGlass = new THREE.MeshStandardMaterial({ color: 0xf2cc9c, emissive: 0xe59a57, roughness: 0.38 });
const markerLight = new THREE.MeshBasicMaterial({ color: 0xffe6bf });
const rearLight = new THREE.MeshBasicMaterial({ color: 0xb95145 });

export function buildRailStation(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const { group, root } = part(ctx);
  const batch = new StaticGeometryBatcher();
  const rotation = ctx?.rotation ?? 0;
  const { entry, exit } = ports(ctx, railStationSides(rotation));
  const curve = new RailCurve(entry, exit);
  layLine(batch, curve, false);
  const deckY = (ctx?.railRoute?.height ?? 0.05) - 0.015;

  // Platform along the front side, canopy on slim posts, a clock and a bench
  const station = ctx?.station;
  const front = station?.platformSide ?? (2 + rotation) % 4;
  const [fx, fz] = COASTER_SIDES[front];
  const at = (along: number, out: number, y: number): [number, number, number] =>
    [fz !== 0 ? along : fx * out, y, fx !== 0 ? along : fz * out];
  const size = (wAlong: number, h: number, dOut: number): [number, number, number] =>
    fx !== 0 ? [dOut, h, wAlong] : [wAlong, h, dOut];
  const platform = station?.halls ? stationStone() : pastelMaterial(0xf0dfd4);
  const moon = surrealMode() && station?.vaultSide !== undefined;
  const trim = moon ? moonStone() : station?.halls ? stationFrame() : pastelMaterial(0xc3b2e0);
  const raised = deckY > ELEVATED;
  const length = raised ? 0.68 : 1;
  const centre = raised ? -0.16 : 0;
  batch.add(platform, new THREE.BoxGeometry(...size(length, deckY, 0.3)), { pos: at(centre, 0.33, deckY / 2) });
  batch.add(pastelMaterial(0xf6dca0), new THREE.BoxGeometry(...size(length, 0.006, 0.03)), { pos: at(centre, 0.2, deckY + 0.003) });
  if (raised) {
    // Stairs down from a raised platform
    for (let k = 0; k < 4; k++) {
      const h = deckY * (4 - k) / 4;
      batch.add(platform, new THREE.BoxGeometry(...size(0.08, h, 0.26)), { pos: at(0.22 + k * 0.08, 0.35, h / 2) });
    }
  }
  const vaultSide = station?.vaultSide;
  const gold = stationBrass();
  if (station && vaultSide !== undefined) {
    const joined = (1 << vaultSide) | (station.halls & (1 << ((vaultSide + 2) % 4)));
    const farSide = (vaultSide + 2) % 4;
    const ribs = [0, COASTER_SIDES[vaultSide][0] * 0.5 + COASTER_SIDES[vaultSide][1] * 0.5];
    const glazing: THREE.BufferGeometry[] = [stationVault(batch, vaultSide, ribs.concat(joined & (1 << farSide) ? [] : [-ribs[1]]))];
    if (!(joined & (1 << farSide))) {
      // Open end of the barrel: glazed gable with rosette and string lights
      const [gx, gz] = COASTER_SIDES[farSide];
      glazing.push(stationGable().rotateY(Math.atan2(gx, gz)).translate(gx * 0.5, STATION_EAVE, gz * 0.5));
      addStationGableTrim(batch, gx, gz);
    }
    const canopy = new THREE.Mesh(glazing.length > 1 ? mergeGeometries(glazing)! : glazing[0], stationGlazing());
    if (glazing.length > 1) for (const geometry of glazing) geometry.dispose();
    canopy.name = 'Bahnhofshalle';
    canopy.userData.noAO = true;
    root.add(canopy);
    if (moon) {
      if (ctx?.showStationClock) addMoonClock(batch, vaultSide, ctx.raisedStationClock);
      addMoonArcade(batch, station.halls);
    } else {
      if (ctx?.showStationClock) addStationClockTower(batch);
      for (const x of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) addStationColumn(batch, x, z);
      addStationArcade(batch, station.halls);
    }
    const axisX = vaultSide % 2 !== 0;
    for (const along of [-0.2, 0.2]) {
      addStationLantern(batch, axisX ? along : 0, stationRoofHeight(vaultSide, 0, 0) - 0.005, axisX ? 0 : along, deckY + 0.43);
    }
  } else {
    const canopyY = deckY + 0.43;
    for (const along of [-0.36, 0.36]) {
      batch.add(trim, new THREE.BoxGeometry(0.025, 0.42, 0.025), { pos: at(along, 0.4, deckY + 0.21) });
      batch.add(gold, new THREE.SphereGeometry(0.02, 8, 6), { pos: at(along, 0.4, deckY + 0.42) });
      batch.add(stationRose(), new THREE.BoxGeometry(0.06, 0.03, 0.06), { pos: at(along, 0.4, deckY + 0.015) });
    }
    batch.add(stationLilac(), new THREE.BoxGeometry(...size(1.04, 0.035, 0.46)), { pos: at(0, 0.3, canopyY) });
    for (const out of [0.16, 0.44]) {
      batch.add(stationCream(), new THREE.BoxGeometry(...size(1.04, 0.004, 0.035)), { pos: at(0, out, canopyY + 0.018) });
    }
    batch.add(stationCream(), new THREE.BoxGeometry(...size(1.06, 0.02, 0.48)), { pos: at(0, 0.3, deckY + 0.405) });
    batch.add(gold, new THREE.BoxGeometry(...size(0.9, 0.012, 0.03)), { pos: at(0, 0.3, canopyY + 0.022) });
    // Scalloped rose valance on both long edges, a bulb in every scallop
    for (const sign of [-1, 1]) {
      const out = 0.3 + sign * 0.245;
      batch.add(stationRose(), stationScallops(1.06, 9, 0.052), {
        pos: at(0, out, deckY + 0.397), rot: [0, fx !== 0 ? Math.PI / 2 : 0, 0]
      });
      for (let k = 0; k < 9; k++) {
        const [bx, , bz] = at(-0.53 + (k + 0.5) * 1.06 / 9, out + sign * 0.009, 0);
        batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.01, 6, 4), { pos: [bx, deckY + 0.397 - 0.032, bz] });
      }
    }
    for (const along of [-0.26, 0.26]) {
      const [lx, , lz] = at(along, 0.3, 0);
      addStationLantern(batch, lx, deckY + 0.395, lz, deckY + 0.31);
    }
  }
  if (station) {
    const back = (front + 2) % 4;
    if (station.accessSides & (1 << back)) {
      batch.add(platform, new THREE.BoxGeometry(...size(0.48, deckY, 0.32)), { pos: at(0, -0.34, deckY / 2) });
      batch.add(sleeper(), new THREE.BoxGeometry(...size(0.24, 0.018, 0.4)), { pos: at(0, 0, deckY + 0.017) });
    }
    for (const side of [(front + 1) % 4, (front + 3) % 4]) {
      if (!(station.accessSides & (1 << side))) continue;
      const [dx, dz] = COASTER_SIDES[side];
      batch.add(platform, new THREE.BoxGeometry(...size(0.20, deckY, 0.36)), { pos: at((dx || dz) * 0.40, 0.14, deckY / 2) });
    }
    if (station.park) {
      group.userData.nightLightOffset = new THREE.Vector3(...at(0, 0.42, deckY + 0.25)).applyAxisAngle(UP, root.rotation.y);
      group.userData.nightLightColor = 0xffc49b;
      group.userData.nightLightPriority = 1.5;
      batch.add(pastelMaterial(0xe4c6cf), new THREE.BoxGeometry(...size(0.96, 0.018, 0.31)), { pos: at(0, 0.345, deckY + 0.006) });
      for (const along of [-0.43, 0.43]) {
        batch.add(trim, new THREE.CylinderGeometry(0.017, 0.032, 0.19, 8), { pos: at(along, 0.45, deckY + 0.10) });
        batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.045, 12, 8), { pos: at(along, 0.45, deckY + 0.22) });
      }
    }
  }
  // Clock without numbers: under the plain canopy on a short cord, under the glass vault on a golden rod from the purlin
  let clockOut = 0.24;
  if (station && vaultSide !== undefined) {
    const acrossIsOut = vaultSide % 2 !== 0 ? fz !== 0 : fx !== 0;
    clockOut = acrossIsOut ? 0.29 : 0.34;
    const [cx, , cz] = at(0, clockOut, 0);
    const rodBottom = deckY + 0.35, rodTop = stationRoofHeight(vaultSide, cx, cz) - 0.01;
    batch.add(gold, new THREE.CylinderGeometry(0.003, 0.003, rodTop - rodBottom, 5), { pos: [cx, (rodTop + rodBottom) / 2, cz] });
  } else {
    batch.add(sharedLampMaterial, new THREE.BoxGeometry(...size(0.6, 0.01, 0.02)), { pos: at(0, 0.3, deckY + 0.39) });
    batch.add(trim, new THREE.CylinderGeometry(0.004, 0.004, 0.06, 5), { pos: at(0, clockOut, deckY + 0.37) });
  }
  const clockFace = (radius: number, thick: number) => {
    const face = new THREE.CylinderGeometry(radius, radius, thick, 18);
    face.rotateX(Math.PI / 2);
    if (fx !== 0) face.rotateY(Math.PI / 2);
    return face;
  };
  batch.add(gold, clockFace(0.058, 0.014), { pos: at(0, clockOut, deckY + 0.3) });
  batch.add(stationCream(), clockFace(0.05, 0.02), { pos: at(0, clockOut, deckY + 0.3) });
  // Benches with iron ends, slatted back and a rose seat; the second one and the planters only where there is room
  const benchSpots = station && !raised ? [-0.26, 0.24] : [station ? -0.26 : -0.12];
  const seatPaint = pastelMaterial(PASTEL.rose), slatPaint = pastelMaterial(0xf6c9d6);
  for (const along of benchSpots) {
    batch.add(seatPaint, new THREE.BoxGeometry(...size(0.24, 0.02, 0.07)), { pos: at(along, 0.42, deckY + 0.05) });
    for (const end of [-1, 1]) {
      batch.add(trim, new THREE.BoxGeometry(...size(0.012, 0.06, 0.075)), { pos: at(along + end * 0.114, 0.43, deckY + 0.03) });
      batch.add(gold, new THREE.SphereGeometry(0.011, 6, 5), { pos: at(along + end * 0.114, 0.455, deckY + 0.092) });
    }
    for (const lift of [0.075, 0.1]) {
      batch.add(slatPaint, new THREE.BoxGeometry(...size(0.24, 0.018, 0.012)), { pos: at(along, 0.462, deckY + lift) });
    }
  }
  if (station && !raised) {
    for (const along of [-0.41, 0.41]) {
      batch.add(stationLilac(), new THREE.CylinderGeometry(0.036, 0.026, 0.045, 9), { pos: at(along, 0.28, deckY + 0.0225) });
      for (const [dx, dy, color] of [[-0.016, 0.055, PASTEL.pink], [0.014, 0.062, PASTEL.mustard], [0, 0.07, PASTEL.rose]] as const) {
        batch.add(pastelMaterial(color), new THREE.SphereGeometry(0.02, 7, 5), { pos: at(along + dx, 0.28, deckY + dy) });
      }
    }
  }
  if (station && !group.userData.nightLightOffset) {
    // Warm light from the lanterns under the canopy
    group.userData.nightLightOffset = vaultSide === undefined
      ? new THREE.Vector3(...at(0, 0.3, deckY + 0.34)).applyAxisAngle(UP, root.rotation.y)
      : new THREE.Vector3(0, 0.5, 0);
    group.userData.nightLightColor = 0xffc49b;
    group.userData.nightLightPriority = vaultSide === undefined ? 0.8 : 1.2;
  }
  batch.flushInto(root);

  const train = ctx?.railRoute?.train;
  if (!train) return group;

  const path = new THREE.CurvePath<THREE.Vector3>();
  for (const seg of train.segments) path.add(new RailCurve(seg.entry, seg.exit, new THREE.Vector3(seg.dx, seg.dy, seg.dz)));
  const total = path.getLength();
  const lengths = path.getCurveLengths();
  const clearance = CAR_SPACING + HALF_CAR + 0.095;
  const stops = train.stops.map(index => {
    const centre = ((lengths[index - 1] ?? 0) + lengths[index]) / 2;
    return train.closed ? centre : THREE.MathUtils.clamp(centre, clearance, total - clearance);
  });

  // One reversible set with a central motor car. At a terminus the whole set
  // stays put and changes direction; only the white and red markers swap.
  const legs = stops.flatMap((from, i) => {
    if (train.closed) {
      const next = stops[(i + 1) % stops.length];
      return [{ from, to: next > from ? next : next + total, stop: i }];
    }
    return i + 1 < stops.length ? [{ from, to: stops[i + 1], stop: i }] : [];
  });
  if (!train.closed) {
    for (let i = stops.length - 1; i > 0; i--) legs.push({ from: stops[i], to: stops[i - 1], stop: i });
  }
  const timetable = legs.map(leg => ({ ...leg, time: Math.max(2.5, Math.abs(leg.to - leg.from) / SPEED * 1.35) }));
  const cycle = timetable.reduce((sum, leg) => sum + DWELL + leg.time, 0);

  const surreal = surrealMode();
  const palette = (surreal ? SURREAL_TRAIN_PALETTES : ORIGINAL_TRAIN_PALETTES)[seed % 3];
  const enamel = pastelMaterial(palette[0]);
  const roofPaint = pastelMaterial(palette[1]);
  const metal = pastelMaterial(surreal ? SURREAL_TRAIN_METAL_COLOR : ORIGINAL_TRAIN_METAL_COLOR);
  const wood = pastelMaterial(surreal ? SURREAL_TRAIN_WOOD_COLOR : ORIGINAL_TRAIN_WOOD_COLOR);
  const brass = pastelMaterial(surreal ? SURREAL_TRAIN_TRIM_COLOR : ORIGINAL_TRAIN_TRIM_COLOR);
  const ends: { mesh: THREE.Mesh; direction: number }[] = [];
  const cars = Array.from({ length: 3 }, (_, i) => {
    const car = new THREE.Group();
    car.name = i === 1 ? 'Triebwagen' : 'Aussichtswagen';
    const parts = new StaticGeometryBatcher();
    const box = (material: THREE.Material, size: [number, number, number], pos: [number, number, number]) =>
      parts.add(material, new THREE.BoxGeometry(...size), { pos });
    const motor = i === 1;
    const roofY = motor ? 0.258 : surreal ? SURREAL_TRAIN_ROOF_Y : ORIGINAL_TRAIN_ROOF_Y;
    box(metal, [0.151, 0.026, 0.294], [0, 0.038, 0]);
    box(wood, [0.172, 0.016, 0.284], [0, 0.058, 0]);
    for (const side of [-1, 1]) {
      box(enamel, [0.016, motor ? 0.081 : 0.055, 0.284], [side * 0.08, motor ? 0.108 : 0.095, 0]);
      box(brass, [0.006, 0.006, 0.254], [side * 0.09, 0.104, 0]);
      for (const z of [-0.103, 0.103]) {
        const wheel = new THREE.CylinderGeometry(0.026, 0.026, 0.015, 12).rotateZ(Math.PI / 2);
        parts.add(metal, wheel, { pos: [side * GAUGE, 0.022, z] });
      }
      for (const z of [-0.132, 0, 0.132]) box(enamel, [0.012, roofY - 0.111, 0.012], [side * 0.081, (roofY + 0.111) / 2, z]);
      if (motor) {
        for (const z of [-0.068, 0.068]) box(warmGlass, [0.008, 0.074, 0.107], [side * 0.081, 0.188, z]);
      }
    }
    for (const z of [-1, 1]) {
      box(enamel, [0.154, 0.068, 0.014], [0, 0.100, z * 0.14]);
      if (motor) box(warmGlass, [0.135, 0.068, 0.009], [0, 0.192, z * 0.137]);
      else box(wood, [0.129, 0.017, 0.036], [0, 0.087, z * 0.075]);
    }
    const roof = new THREE.Shape().moveTo(-0.102, 0);
    roof.quadraticCurveTo(0, 0.045, 0.102, 0);
    roof.lineTo(0.102, -0.009).quadraticCurveTo(0, 0.031, -0.102, -0.009).closePath();
    parts.add(roofPaint, new THREE.ExtrudeGeometry(roof, { depth: 0.30, bevelEnabled: false, curveSegments: 8 }), {
      pos: [0, roofY, -0.15]
    });
    box(warmGlass, [0.021, 0.006, 0.165], [0, roofY - 0.007, 0]);
    parts.flushInto(car);
    if (!motor) {
      const spill = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.26).rotateX(-Math.PI / 2), spillMaterial());
      spill.position.y = 0.068;
      spill.userData.noAO = true;
      car.add(spill);
      const direction = i === 0 ? -1 : 1;
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), markerLight);
      mesh.position.set(0, 0.11, direction * 0.15);
      car.add(mesh);
      ends.push({ mesh, direction });
    }
    root.add(car);
    return car;
  });

  const links = cars.slice(1).map(() => {
    const link = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.018, 1), metal);
    root.add(link);
    return link;
  });
  const seats: SeatAnchor[] = [cars[0], cars[2]].flatMap(car => [-1, 1].flatMap(side => [-1, 1].map(row => ({
    object: car,
    local: new THREE.Vector3(side * 0.04, surreal ? SURREAL_TRAIN_SEAT_Y : ORIGINAL_TRAIN_SEAT_Y, row * 0.075),
    face: new THREE.Vector3(0, 0, 1),
    pose: 'ride' as const
  }))));
  const frontBogie = new THREE.Vector3(), rearBogie = new THREE.Vector3();
  const frontLink = new THREE.Vector3(), rearLink = new THREE.Vector3();
  const sample = (distance: number, target: THREE.Vector3) => {
    const along = train.closed ? ((distance % total) + total) % total : distance;
    // CurvePath.getPoint already takes a fraction of arc length.
    path.getPoint(along / total, target);
  };
  const place = (centre: number, direction: number) => {
    warmGlass.emissiveIntensity = 0.30 + 1.35 * dreamFxUniforms.uGlow.value;
    for (const [i, car] of cars.entries()) {
      const distance = centre + (i - 1) * CAR_SPACING;
      sample(distance - 0.103, rearBogie);
      sample(distance + 0.103, frontBogie);
      car.position.copy(rearBogie).lerp(frontBogie, 0.5);
      tangent.subVectors(frontBogie, rearBogie).normalize();
      right.crossVectors(UP, tangent).normalize();
      up.crossVectors(tangent, right);
      car.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, tangent));
    }
    for (const [i, link] of links.entries()) {
      rearLink.set(0, 0.037, HALF_CAR).applyQuaternion(cars[i].quaternion).add(cars[i].position);
      frontLink.set(0, 0.037, -HALF_CAR).applyQuaternion(cars[i + 1].quaternion).add(cars[i + 1].position);
      link.position.copy(rearLink).lerp(frontLink, 0.5);
      link.scale.z = rearLink.distanceTo(frontLink) + 0.014;
      link.quaternion.setFromUnitVectors(FORWARD, tangent.subVectors(frontLink, rearLink).normalize());
    }
    for (const end of ends) end.mesh.material = end.direction === direction ? markerLight : rearLight;
    for (const seat of seats) seat.face.z = direction;
  };

  const offset = (seed % 53) * 0.7;
  let stopNow = -1, dwellLeft = 0, arrivals = 0;
  let lastElapsed = -Infinity, lastDeparture = -1, lastBrake = -1;
  group.userData.animateRide = (elapsed: number, sound?: (cue: RailSound, source: THREE.Object3D) => void) => {
    const run = elapsed + offset;
    let t = run % cycle;
    const round = Math.floor(run / cycle);
    const continuous = elapsed > lastElapsed && elapsed - lastElapsed < 0.35;
    lastElapsed = elapsed;
    for (const [k, leg] of timetable.entries()) {
      const phase = t - DWELL;
      if (phase >= leg.time) {
        t -= DWELL + leg.time;
        continue;
      }
      arrivals = round * timetable.length + k;
      const direction = Math.sign(leg.to - leg.from);
      stopNow = phase < 0 ? leg.stop : -1;
      dwellLeft = Math.max(0, -phase);
      const progress = THREE.MathUtils.clamp(phase / leg.time, 0, 1);
      const eased = progress * progress * (3 - 2 * progress);
      place(THREE.MathUtils.lerp(leg.from, leg.to, eased), direction);
      if (phase >= 0 && lastDeparture !== arrivals) {
        lastDeparture = arrivals;
        if (continuous && phase < 0.35) sound?.('departure', cars[1]);
      }
      if (phase >= leg.time - Math.min(0.85, leg.time * 0.4) && lastBrake !== arrivals) {
        lastBrake = arrivals;
        if (continuous) sound?.('brake', cars[1]);
      }
      return;
    }
  };
  group.userData.animateRide(0);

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

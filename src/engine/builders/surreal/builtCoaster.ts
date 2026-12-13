import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher, sharedWindowMaterial } from '../buildingBuilders';
import { calmGlow } from './mysticKit';
import {
  SLIM_ARCH, addGateArch, addRibbon, addSlimPost, archFits, pairHighSupports, ribbonMaterials, ribbonUnderside,
  type RibbonSize, type TrackFrame
} from './coasterRibbon';
import {
  BUILT_STYLES, CREAM, UP, box, pillar, ribbedTower, roofTone, stucco, sweepBox, type Point
} from './builtKit';

/*
 * The original "Turmbahn" (`park_coaster`, 4×3) is a figure eight around a
 * gate tower in house style: the track
 * leaves a roofed station on the west side, dips through the tower's ground
 * arch, climbs the east loop to its summit and drops back through the open
 * upper storey of the same tower. A level stucco track beam in the house
 * colours with a cream cap rests on plain square pillars; little stucco cars.
 * In Surreal-Test the track is a rosé band with a pale upper edge and the high
 * pillars are combined into slim gate arches (see coasterRibbon.ts).
 */

const TRACK_W = 0.13, TRACK_H = 0.08;
const PILLAR_STEP = 0.6;

/** Track supports skip the tower (it carries the track itself) and the station. */
function pillarKind(p: THREE.Vector3, under: number, deckH: number): 'high' | 'low' | 'skip' {
  if (under < deckH + 0.14) return 'skip';
  if (Math.hypot(p.x, p.z) < 0.62) return 'skip';
  if (p.x < -1.4 && Math.abs(p.z) < 0.75) return 'skip';
  return under > deckH + TURM_ARCH_FROM ? 'high' : 'low';
}

/** Pillars whose top is higher than this above the lawn become gate arches (two per arch). */
export const TURM_ARCH_FROM = 0.85;
/** The band: as wide and high as the old stucco beam, so the cars sit as before. */
export const TURM_RIBBON: RibbonSize = { width: TRACK_W, height: TRACK_H, centre: 0, capWidth: TRACK_W - 0.012, capHeight: 0.017 };

/**
 * Surreal-Test track of the Turmbahn: one continuous rosé band with a pale
 * upper edge (satin), level like the old beam. High pillars are combined in
 * pairs into slim stucco gate arches with a gold line; low ones stay plain
 * stucco pillars.
 */
function addRibbonTrack(batch: StaticGeometryBatcher, path: THREE.Curve<THREE.Vector3>, seed: number, wallColor: number, deckH: number): void {
  const frame: TrackFrame = (u, point, tangent, right) => {
    path.getPointAt(u, point);
    path.getTangentAt(u, tangent);
    right.crossVectors(UP, tangent).normalize();
  };
  addRibbon(batch, ribbonMaterials(seed), frame, TURM_RIBBON, 520, true);

  const length = path.getLength();
  const under = ribbonUnderside(TURM_RIBBON);
  const p = new THREE.Vector3(), t = new THREE.Vector3();
  const at = (d: number) => path.getPointAt(d / length, p);
  const positions: number[] = [];
  for (let d = PILLAR_STEP / 2; d < length; d += PILLAR_STEP) positions.push(d);
  const { arches, rest } = pairHighSupports(positions, d => {
    at(d);
    return pillarKind(p, p.y + under - 0.008, deckH);
  });
  // Schienenband: porcelain everywhere, so the band and its supports stand apart from the stucco tower
  for (const d of rest) {
    at(d);
    addSlimPost(batch, p.x, p.z, deckH, p.y + under - 0.004);
  }
  for (const d of arches) {
    at(d);
    path.getTangentAt(d / length, t);
    const across = new THREE.Vector3().crossVectors(UP, t);
    const crown = p.y + under + 0.012;
    if (archFits(crown, SLIM_ARCH, deckH)) addGateArch(batch, p.x, p.z, deckH, crown, across, SLIM_ARCH);
    else addSlimPost(batch, p.x, p.z, deckH, p.y + under - 0.004);
  }
}

/**
 * The previous track (before section 40 of optik-aenderungen.md): a level
 * stucco beam in the wall colour (0.13 × 0.08) with a wider cream cap and a
 * deep underside strip, on plain square pillars every 0.6. Still drawn in the
 * "Original" view.
 */
export function ORIGINAL_addBuiltCoasterTrack(
  batch: StaticGeometryBatcher, path: THREE.CatmullRomCurve3, wallColor: number,
  wall: THREE.Material, cream: THREE.Material, deep: THREE.Material, deckH: number
): void {
  const length = path.getLength();
  batch.add(wall, sweepBox(path, TRACK_W, TRACK_H, 520), {});
  const lifted = (dy: number) => new THREE.CatmullRomCurve3(
    path.getSpacedPoints(520).slice(0, 520).map(p => p.setY(p.y + dy)), true, 'centripetal'
  );
  batch.add(cream, sweepBox(lifted(TRACK_H / 2 + 0.008), TRACK_W + 0.03, 0.016, 520), {});
  batch.add(deep, sweepBox(lifted(-TRACK_H / 2 - 0.006), TRACK_W - 0.03, 0.012, 520), {});

  // Plain square pillars carry the track; the tower and the station carry their parts
  const pillarStep = PILLAR_STEP;
  for (let d = pillarStep / 2; d < length; d += pillarStep) {
    const p = path.getPointAt(d / length);
    const under = p.y - TRACK_H / 2 - 0.008;
    if (under < deckH + 0.14) continue;
    if (Math.hypot(p.x, p.z) < 0.62) continue;
    if (p.x < -1.4 && Math.abs(p.z) < 0.75) continue;
    pillar(batch, wallColor, p.x, p.z, deckH, under, 0.08);
  }
}

export function buildBuiltCoaster(seed: number, _level = 1, _ctx?: AdjacencyContext, ribbon = false): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const style = BUILT_STYLES[seed % BUILT_STYLES.length];
  const wall = stucco(style.wall), deep = stucco(style.deep), cream = stucco(CREAM);
  const roof = stucco(roofTone(style.wall)), accent = stucco(style.accent);
  const light = calmGlow(0xfff0d6);
  const summit = 1.9 + (seed % 3) * 0.1;
  const deckH = 0;

  // No plinth: pillars, tower and station stand on the lawn like the houses

  // The figure eight: station on the west side heading north, low through the
  // tower's ground arch (NW→SE), up the east loop, high through its upper
  // storey (NE→SW) and round the south-west back into the station
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.6, 0.32, 0.62),
    new THREE.Vector3(-1.6, 0.32, 0.0),
    new THREE.Vector3(-1.6, 0.33, -0.55),
    new THREE.Vector3(-1.3, 0.5, -1.1),
    new THREE.Vector3(-0.62, 0.72, -1.12),
    new THREE.Vector3(-0.4, 0.5, -0.4),
    new THREE.Vector3(0, 0.42, 0),
    new THREE.Vector3(0.4, 0.46, 0.4),
    new THREE.Vector3(0.66, 0.6, 1.05),
    new THREE.Vector3(1.32, 0.92, 1.12),
    new THREE.Vector3(1.75, 1.35, 0.45),
    new THREE.Vector3(1.75, 1.75, -0.35),
    new THREE.Vector3(1.3, summit, -1.06),
    new THREE.Vector3(0.62, summit - 0.12, -1.14),
    new THREE.Vector3(0.4, 1.36, -0.4),
    new THREE.Vector3(0, 1.22, 0),
    new THREE.Vector3(-0.4, 1.02, 0.4),
    new THREE.Vector3(-0.72, 0.7, 1.05),
    new THREE.Vector3(-1.3, 0.44, 1.14)
  ], true, 'centripetal');
  const length = path.getLength();
  // Bauform „Turmbahn · Schienenband“: rosé band and gate arches; otherwise the stucco beam
  if (ribbon) addRibbonTrack(batch, path, seed, style.wall, deckH);
  else ORIGINAL_addBuiltCoasterTrack(batch, path, style.wall, wall, cream, deep, deckH);

  // The gate tower, turned 45° so both lines pass straight through its faces:
  // four corner piers, an open ground arch, a storey with windows, an open
  // upper storey, a top storey and a roof terrace with a parasol
  const turn = Math.PI / 4;
  const tw = 0.4;
  const local = (x: number, z: number): [number, number] => [
    x * Math.cos(turn) + z * Math.sin(turn), -x * Math.sin(turn) + z * Math.cos(turn)
  ];
  const tbox = (mat: THREE.Material, size: Point, x: number, y: number, z: number) => {
    const [wx, wz] = local(x, z);
    box(batch, mat, size, [wx, y, wz], turn);
  };
  const towerTop = summit + 0.1;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) tbox(wall, [0.13, towerTop - deckH, 0.13], sx * (tw - 0.065), deckH + (towerTop - deckH) / 2, sz * (tw - 0.065));
  }
  const storey = (y0: number, y1: number, withWindows: boolean) => {
    tbox(wall, [tw * 2 - 0.02, y1 - y0, tw * 2 - 0.02], 0, (y0 + y1) / 2, 0);
    tbox(cream, [tw * 2 + 0.03, 0.025, tw * 2 + 0.03], 0, y0 + 0.0125, 0);
    if (!withWindows) return;
    for (const [fx, fz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
      for (const o of [-0.13, 0.13]) {
        const x = fx ? fx * (tw - 0.004) : o, z = fz ? fz * (tw - 0.004) : o;
        tbox(sharedWindowMaterial, fx ? [0.012, (y1 - y0) * 0.5, 0.1] : [0.1, (y1 - y0) * 0.5, 0.012], x, (y0 + y1) / 2 + 0.01, z);
      }
    }
  };
  storey(0.84, 1.1, true);
  storey(1.66, towerTop, true);
  tbox(roof, [tw * 2 + 0.06, 0.05, tw * 2 + 0.06], 0, towerTop + 0.025, 0);
  for (const [fx, fz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    tbox(cream, fx ? [0.03, 0.07, tw * 2 + 0.06] : [tw * 2 + 0.06, 0.07, 0.03], fx * (tw + 0.015), towerTop + 0.085, fz * (tw + 0.015));
  }
  // Arch heads over the openings: a cream band at the top of each open storey
  tbox(cream, [tw * 2 + 0.02, 0.03, tw * 2 + 0.02], 0, 0.84 - 0.015, 0);
  tbox(cream, [tw * 2 + 0.02, 0.03, tw * 2 + 0.02], 0, 1.66 - 0.015, 0);
  const coral = stucco(0xf29a8a);
  tbox(cream, [0.02, 0.32, 0.02], 0.12, towerTop + 0.21, 0.12);
  { const [wx, wz] = local(0.12, 0.12); batch.add(coral, new THREE.ConeGeometry(0.2, 0.08, 10), { pos: [wx, towerTop + 0.39, wz] }); }
  batch.add(light, new THREE.SphereGeometry(0.045, 12, 10), { pos: [0, 0.78, 0] });

  // The station on the west side: platform, roof on posts, a ticket booth
  const trackX = -1.6, stationY = 0.32;
  const platX = trackX - 0.24, platTop = stationY - 0.01;
  const zA = -0.62, zB = 0.68, zMid = (zA + zB) / 2, zLen = zB - zA;
  box(batch, wall, [0.28, platTop - deckH, zLen], [platX, deckH + (platTop - deckH) / 2, zMid]);
  box(batch, cream, [0.3, 0.02, zLen + 0.04], [platX, platTop + 0.01, zMid]);
  for (let k = 0; k < 3; k++) {
    const h = (platTop - deckH) * (3 - k) / 3;
    box(batch, cream, [0.24, h, 0.1], [platX, deckH + h / 2, zB + 0.07 + k * 0.1]);
  }
  box(batch, wall, [0.12, stationY - TRACK_H / 2 - deckH, zLen], [trackX, deckH + (stationY - TRACK_H / 2 - deckH) / 2, zMid]);
  const roofY = 0.82;
  for (const z of [zA + 0.06, zMid, zB - 0.06]) {
    ribbedTower(batch, style.wall, trackX + 0.15, z, deckH, roofY - deckH, 0.03, 0);
    ribbedTower(batch, style.wall, platX - 0.1, z, platTop + 0.02, roofY - platTop - 0.02, 0.03, 0);
  }
  const roofW = (trackX + 0.21) - (platX - 0.17), roofCx = ((trackX + 0.21) + (platX - 0.17)) / 2;
  box(batch, roof, [roofW, 0.06, zLen + 0.08], [roofCx, roofY + 0.03, zMid]);
  box(batch, cream, [roofW + 0.06, 0.025, zLen + 0.14], [roofCx, roofY + 0.07, zMid]);
  box(batch, accent, [0.015, 0.05, zLen + 0.02], [platX - 0.17, roofY + 0.005, zMid]);
  for (const z of [zA + 0.3, zMid, zB - 0.3]) {
    batch.add(light, new THREE.SphereGeometry(0.03, 10, 8), { pos: [platX + 0.02, roofY - 0.04, z] });
  }
  const bx = -1.8, bz = 1.28;
  box(batch, accent, [0.26, 0.28, 0.24], [bx, deckH + 0.14, bz]);
  box(batch, sharedWindowMaterial, [0.01, 0.09, 0.14], [bx + 0.131, deckH + 0.18, bz]);
  box(batch, roof, [0.34, 0.04, 0.32], [bx, deckH + 0.3, bz]);
  box(batch, cream, [0.36, 0.02, 0.34], [bx, deckH + 0.33, bz]);
  batch.flushInto(root);

  // Little stucco cars: a body with a cream rim, the lead car with a nose light
  const tangent = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const axesAt = (u: number) => {
    path.getTangentAt(u, tangent);
    right.crossVectors(UP, tangent).normalize();
    up.crossVectors(tangent, right).normalize();
  };
  const bodyY = TRACK_H / 2 + 0.026;
  const cars = Array.from({ length: 3 }, (_, i) => {
    const car = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = i === 0 ? deep : i === 1 ? accent : wall;
    box(parts, cream, [0.1, 0.03, 0.2], [0, TRACK_H / 2 + 0.012, 0]);
    box(parts, paint, [0.19, 0.085, 0.24], [0, bodyY + 0.0425, 0]);
    box(parts, cream, [0.2, 0.016, 0.25], [0, bodyY + 0.093, 0]);
    box(parts, roof, [0.15, 0.01, 0.2], [0, bodyY + 0.087, 0]);
    if (i === 0) {
      box(parts, paint, [0.17, 0.07, 0.06], [0, bodyY + 0.035, 0.145]);
      parts.add(light, new THREE.SphereGeometry(0.022, 10, 8), { pos: [0, bodyY + 0.05, 0.18] });
    }
    parts.flushInto(car);
    root.add(car);
    return car;
  });

  root.userData.nightLightOffset = new THREE.Vector3(platX, roofY - 0.1, zMid);
  root.userData.nightLightColor = 0xffd9a8;

  // Timing: slower uphill, a gentle rush down, waiting at the station
  const STEPS = 120;
  const lapTimes = [0];
  const distancePerStep = length / STEPS;
  for (let i = 1; i <= STEPS; i++) {
    const height = path.getPointAt((i - 0.5) / STEPS).y;
    lapTimes.push(lapTimes[i - 1] + distancePerStep / (0.42 + Math.sqrt(Math.max(0, summit - height)) * 0.72));
  }
  const lap = lapTimes[STEPS];
  const carSpacing = 0.27 / length;
  const loadTime = 9;
  const cycle = loadTime + lap;
  const offset = (seed % 100) * 0.13;
  let clock = 0;
  const phase = () => (clock + offset) % cycle;
  const gate = {
    boarding: () => phase() < loadTime - 2.5,
    docked: () => phase() < loadTime,
    lap: () => Math.floor((clock + offset) / cycle)
  };
  // The cars wait with the lead car a little past the middle of the station
  const startU = 0.06;
  root.userData.animateRide = (elapsed: number) => {
    clock = elapsed;
    const t = Math.max(0, phase() - loadTime);
    const i = Math.max(1, lapTimes.findIndex(time => time >= t));
    const lead = (i - 1 + (t - lapTimes[i - 1]) / (lapTimes[i] - lapTimes[i - 1])) / STEPS;
    cars.forEach((car, index) => {
      const at = (1 + startU + lead - index * carSpacing) % 1;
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

/** Bauform „Turmbahn · Schienenband“ (section 40 of optik-aenderungen.md). */
export function buildBuiltRibbonCoaster(seed: number, level = 1, ctx?: AdjacencyContext): THREE.Group {
  return buildBuiltCoaster(seed, level, ctx, true);
}

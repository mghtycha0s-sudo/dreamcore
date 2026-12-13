import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { annulus } from './builtKit';
import {
  addArchPearl, addGateArch, addRibbon, archFits, pairHighSupports, ribbonMaterials, ribbonUnderside,
  type RibbonSize, type TrackFrame
} from './coasterRibbon';
import { MYSTIC_STYLES, UP, box, calmGlow, cylinder, mysticGold, pearlOrb, satin, stoneOf } from './mysticKit';

/*
 * Ringbahn: three open, floating gates mark the climb, descent and return.
 * The track and its capsule cars share arc-length coordinates and banking.
 * In Surreal-Test the rail is a banked rosé band with a pale upper edge and
 * the high piers are combined into slim gate arches (see coasterRibbon.ts).
 */

/** Where the tapered piers stand along the track (0..1). */
export const ORIGINAL_PORTAL_PIERS = [0.12, 0.265, 0.39, 0.56, 0.69, 0.865] as const;
/** Piers under track higher than this become gate arches, two piers per arch. */
export const PORTAL_ARCH_FROM = 1.0;
/** Clear gap between an arch's crown and the floating band (a light pearl sits in it). */
export const PORTAL_ARCH_GAP = 0.075;
/**
 * The band: its pale upper edge stays below the floating capsules (their
 * underside is 0.086 above the track line).
 */
export const PORTAL_RIBBON: RibbonSize = { width: 0.15, height: 0.09, centre: 0.005, capWidth: 0.13, capHeight: 0.02 };

/**
 * The previous rail (before section 40 of optik-aenderungen.md): a rose satin
 * tube (0xab5f72, radius 0.072) with two gold running edges (radius 0.016,
 * 0.056 to the side and 0.046 up, banked). Still drawn in the "Original" view.
 */
export function ORIGINAL_addPortalRail(
  batch: StaticGeometryBatcher, path: THREE.CatmullRomCurve3, rail: THREE.Material, gold: THREE.Material, railRadius: number,
  axesAt: (t: number) => void, right: THREE.Vector3, up: THREE.Vector3
): void {
  batch.add(rail, new THREE.TubeGeometry(path, 200, railRadius, 10, true));
  for (const side of [-1, 1]) {
    const edge = new THREE.CatmullRomCurve3(Array.from({ length: 120 }, (_, i) => {
      const u = i / 120;
      axesAt(u);
      return path.getPointAt(u).addScaledVector(right, side * 0.056).addScaledVector(up, 0.046);
    }), true);
    batch.add(gold, new THREE.TubeGeometry(edge, 200, 0.016, 6, true));
  }
}

export function buildSurrealCoaster(seed: number, _level = 1, _ctx?: AdjacencyContext, ribbon = false): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const style = MYSTIC_STYLES[seed % MYSTIC_STYLES.length];
  const rail = satin(0xab5f72);
  const frame = satin(0xbd8790);
  const stone = stoneOf(style.stone), ivory = stoneOf(0xf5dfcd);
  const gold = mysticGold();
  const light = calmGlow(0xffe6bc);
  const summit = 1.91 + (seed % 3) * 0.09;

  // The straight along the south side straddles the loop seam at the station.
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.27, 0.34, 0.78),
    new THREE.Vector3(-0.48, 0.34, 0.78),
    new THREE.Vector3(-1.13, 0.52, 0.72),
    new THREE.Vector3(-1.58, 0.89, 0.24),
    new THREE.Vector3(-1.63, 1.48, -0.40),
    new THREE.Vector3(-1.16, summit, -0.90),
    new THREE.Vector3(-0.33, summit - 0.11, -0.96),
    new THREE.Vector3(0.40, 1.12, -0.75),
    new THREE.Vector3(1.03, 0.68, -0.65),
    new THREE.Vector3(1.53, 0.90, -0.50),
    new THREE.Vector3(1.69, 1.27, -0.04),
    new THREE.Vector3(1.50, 0.91, 0.53),
    new THREE.Vector3(0.94, 0.34, 0.78)
  ], true, 'centripetal');
  path.arcLengthDivisions = 480;
  const length = path.getLength();

  // Banking: lean into the curves by the horizontal turn rate, smoothed
  const BANK_STEPS = 240;
  const rawBank = Array.from({ length: BANK_STEPS }, (_, i) => {
    const a = path.getTangentAt(i / BANK_STEPS);
    const b = path.getTangentAt(((i + 1) % BANK_STEPS) / BANK_STEPS);
    // Positive roll tips `up` towards the curve's centre when it turns right
    const turn = (a.x * b.z - a.z * b.x) / (length / BANK_STEPS);
    return THREE.MathUtils.clamp(turn * 0.3, -0.38, 0.38);
  });
  const bank = rawBank.map((_, i) => {
    let sum = 0;
    for (let k = -6; k <= 6; k++) sum += rawBank[(i + k + BANK_STEPS) % BANK_STEPS];
    return sum / 13;
  });
  const bankAt = (t: number) => {
    const f = (((t % 1) + 1) % 1) * BANK_STEPS;
    const i = Math.floor(f);
    return THREE.MathUtils.lerp(bank[i % BANK_STEPS], bank[(i + 1) % BANK_STEPS], f - i);
  };
  const tangent = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const axesAt = (t: number) => {
    path.getTangentAt(t, tangent);
    right.crossVectors(UP, tangent).normalize();
    up.crossVectors(tangent, right).normalize();
    const roll = bankAt(t);
    right.applyAxisAngle(tangent, roll);
    up.applyAxisAngle(tangent, roll);
  };
  const basis = new THREE.Matrix4();
  const railRadius = 0.072;

  // Surreal-Test: a banked rosé band on gate arches; "Original" keeps the tube rail
  const surreal = ribbon;
  if (surreal) {
    const trackFrame: TrackFrame = (u, point, tan, side) => {
      path.getPointAt(u, point);
      axesAt(u);
      tan.copy(tangent);
      side.copy(right);
    };
    addRibbon(batch, ribbonMaterials(seed), trackFrame, PORTAL_RIBBON, 360, true);
  } else ORIGINAL_addPortalRail(batch, path, rail, gold, railRadius, axesAt, right, up);

  // The tilted arches use the same local axes as the cars, with a clear opening
  // around the whole train and a warm inset along both faces.
  const orbHeight = 0.224;
  const euler = new THREE.Euler();
  for (const [u, opening] of [[0.18, 0.35], [0.46, 0.45], [0.79, 0.38]] as const) {
    axesAt(u);
    const center = path.getPointAt(u).addScaledVector(up, orbHeight);
    euler.setFromRotationMatrix(basis.makeBasis(right, up, tangent));
    const rot: [number, number, number] = [euler.x, euler.y, euler.z];
    const outer = opening + 0.093;
    batch.add(frame, annulus(opening, outer, 0.09, 24), { pos: center.toArray(), rot });
    batch.add(gold, new THREE.TorusGeometry(outer - 0.012, 0.015, 8, 48), { pos: center.toArray(), rot });
    for (const face of [-1, 1]) {
      const pos = center.clone().addScaledVector(tangent, face * 0.046).toArray();
      batch.add(light, new THREE.TorusGeometry(opening + 0.014, 0.014, 8, 48), { pos, rot });
    }
  }

  // A few tapered piers leave a visible gap beneath the track. In Surreal-Test
  // the high ones are combined in pairs into slim gate arches, each with a
  // calm light pearl under the floating band.
  const pierAt = (u: number) => {
    const p = path.getPointAt(u);
    const top = p.y - railRadius - 0.14;
    cylinder(batch, frame, 0.029, 0.051, top - 0.055, [p.x, (top + 0.055) / 2, p.z], 10);
    cylinder(batch, stone, 0.07, 0.085, 0.055, [p.x, 0.0275, p.z], 12);
    cylinder(batch, gold, 0.041, 0.029, 0.028, [p.x, top, p.z], 10);
    batch.add(light, new THREE.SphereGeometry(0.022, 10, 8), { pos: [p.x, top + 0.069, p.z] });
  };
  if (!surreal) ORIGINAL_PORTAL_PIERS.forEach(pierAt);
  else {
    const under = ribbonUnderside(PORTAL_RIBBON);
    const { arches, rest } = pairHighSupports([...ORIGINAL_PORTAL_PIERS], u => path.getPointAt(u).y > PORTAL_ARCH_FROM ? 'high' : 'low');
    rest.forEach(pierAt);
    for (const u of arches) {
      axesAt(u);
      const p = path.getPointAt(u);
      // The lowest point of the banked band's underside, then the same floating gap as the piers
      const bottom = p.y + under * up.y - Math.abs(right.y) * PORTAL_RIBBON.width / 2;
      const crown = bottom - PORTAL_ARCH_GAP;
      const across = new THREE.Vector3(right.x, 0, right.z);
      if (!archFits(crown)) {
        pierAt(u);
        continue;
      }
      addGateArch(batch, p.x, p.z, 0, crown, across);
      addArchPearl(batch, p.x, crown + 0.034, p.z);
    }
  }

  const padX = 0.60, padZ = 1.08, padY = 0.29;
  box(batch, stone, [1.36, padY - 0.035, 0.40], [padX, (padY - 0.035) / 2, padZ]);
  box(batch, ivory, [1.40, 0.035, 0.42], [padX, padY - 0.0175, padZ]);
  box(batch, gold, [1.26, 0.01, 0.022], [padX, padY, padZ - 0.168]);
  for (let step = 0; step < 3; step++) {
    const h = padY * (3 - step) / 4;
    box(batch, ivory, [0.68, h, 0.072], [padX, h / 2, 1.306 + step * 0.068]);
  }
  const roofY = 0.84;
  for (const x of [padX - 0.56, padX + 0.56]) {
    cylinder(batch, frame, 0.023, 0.029, roofY - padY, [x, (roofY + padY) / 2, padZ + 0.14], 10);
    batch.add(light, new THREE.SphereGeometry(0.029, 10, 8), { pos: [x, roofY - 0.031, padZ + 0.02] });
  }
  box(batch, ivory, [1.31, 0.045, 0.34], [padX, roofY, padZ + 0.035]);
  box(batch, frame, [1.25, 0.018, 0.29], [padX, roofY + 0.03, padZ + 0.035]);
  batch.flushInto(root);

  // Pearl capsules with a tinted glass upper half and a small running light.
  const orbRadius = 0.138;
  const cars = Array.from({ length: 3 }, (_, i) => {
    const car = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const cap = pearlOrb(parts, style.glass, orbRadius, orbHeight);
    cylinder(parts, gold, 0.063, 0.05, 0.025, [0, orbHeight - orbRadius, 0], 12);
    if (i === 0) {
      parts.add(light, new THREE.SphereGeometry(0.029, 12, 8), { pos: [0, orbHeight - 0.047, orbRadius - 0.005] });
    }
    parts.flushInto(car);
    car.add(cap);
    root.add(car);
    return car;
  });

  root.userData.nightLightOffset = new THREE.Vector3(padX, roofY - 0.09, padZ);
  root.userData.nightLightColor = 0xffe6bc;

  // Glide timing: slower at the crests, a gentle rush on the way down
  const STEPS = 120;
  const lapTimes = [0];
  const distancePerStep = length / STEPS;
  for (let i = 1; i <= STEPS; i++) {
    const height = path.getPointAt((i - 0.5) / STEPS).y;
    lapTimes.push(lapTimes[i - 1] + distancePerStep / (0.44 + Math.sqrt(Math.max(0, summit - height)) * 0.7));
  }
  const lap = lapTimes[STEPS];
  const carSpacing = 0.31 / length;
  // The orbs wait at the slab for riders, then glide one lap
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
  root.userData.animateRide = (elapsed: number) => {
    clock = elapsed;
    const t = Math.max(0, phase() - loadTime);
    const i = Math.max(1, lapTimes.findIndex(time => time >= t));
    const lead = (i - 1 + (t - lapTimes[i - 1]) / (lapTimes[i] - lapTimes[i - 1])) / STEPS;
    cars.forEach((car, index) => {
      const at = (1 + lead - index * carSpacing) % 1;
      path.getPointAt(at, car.position);
      axesAt(at);
      // A faint hover: each orb breathes a few millimetres above the rail
      car.position.addScaledVector(up, Math.sin(elapsed * 1.7 + index * 1.7) * 0.006);
      car.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, tangent));
    });
  };
  root.userData.animateRide(0);
  for (const car of cars) {
    addSeat(root, { object: car, local: new THREE.Vector3(0, orbHeight - 0.09, 0), face: new THREE.Vector3(0, 0, 1), pose: 'ride', gate });
  }
  return root;
}

/** Bauform „Portalbahn · Schienenband“ (section 40 of optik-aenderungen.md). */
export function buildSurrealRibbonCoaster(seed: number, level = 1, ctx?: AdjacencyContext): THREE.Group {
  return buildSurrealCoaster(seed, level, ctx, true);
}

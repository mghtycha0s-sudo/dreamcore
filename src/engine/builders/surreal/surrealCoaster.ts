import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { MYSTIC_STYLES, calmGlow, mysticGold, pearlOrb, ribbedObelisk, satin, stoneOf, veilMaterial } from './mysticKit';

/*
 * Surreal-Test redesign of the Achterbahn (`park_coaster`, 4×3): "Portalbahn",
 * a floating monorail with a quiet, ritual air. One smooth dusk-rose rail with
 * a gold thread hangs in the air; slim ribbed pylons in the style of the
 * Spire-Turm stand beneath it but stop short, a small light floating in the
 * gap. Glass orbs carry the riders through stone-and-gold portals whose inner
 * veil shimmers softly. Same family as the Mondrad (mysticKit). The train
 * docks at a floating stone slab on the south edge, like the original, so
 * Träumer board the same way.
 */

const UP = new THREE.Vector3(0, 1, 0);
function setMotion(group: THREE.Group, update: (elapsed: number) => void): void {
  group.userData.animateRide = update;
  update(0);
}

export function buildSurrealCoaster(seed: number, _level = 1, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const style = MYSTIC_STYLES[seed % MYSTIC_STYLES.length];
  const rail = satin(style.deep);
  const stone = stoneOf(style.stone), rib = stoneOf(style.rib);
  const gold = mysticGold();
  const light = calmGlow(style.glow);
  const summit = 2.05 + (seed % 3) * 0.18;

  // Same footprint and docking side as the original: the train waits along
  // the south edge (+z) heading west, then loops round two soft hills
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.30, 0.36, 0.92),
    new THREE.Vector3(-0.70, 0.38, 0.95),
    new THREE.Vector3(-1.45, 0.57, 0.70),
    new THREE.Vector3(-1.72, 0.94, 0.05),
    new THREE.Vector3(-1.50, 1.48, -0.70),
    new THREE.Vector3(-0.70, summit, -1.00),
    new THREE.Vector3(0.25, 1.52, -1.05),
    new THREE.Vector3(0.95, 0.82, -0.95),
    new THREE.Vector3(1.55, 0.76, -0.52),
    new THREE.Vector3(1.72, 1.18, 0.06),
    new THREE.Vector3(1.50, 0.98, 0.72),
    new THREE.Vector3(0.95, 0.44, 0.93)
  ], true, 'centripetal');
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
  const euler = new THREE.Euler();
  const RAIL_R = 0.062; // was 0.04: thicker so the rail reads from afar

  // The rail: one smooth satin tube, a gold thread on its back and a faint
  // line of light along its underside
  batch.add(rail, new THREE.TubeGeometry(path, 260, RAIL_R, 12, true), {});
  const threadAlong = (offset: number) => new THREE.CatmullRomCurve3(Array.from({ length: 200 }, (_, i) => {
    const t = i / 200;
    axesAt(t);
    return path.getPointAt(t).addScaledVector(up, offset);
  }), true);
  batch.add(gold, new THREE.TubeGeometry(threadAlong(RAIL_R * 0.92), 260, 0.013, 6, true), {});
  batch.add(light, new THREE.TubeGeometry(threadAlong(-RAIL_R * 0.9), 260, 0.011, 6, true), {});

  // Portals the orbs glide through: a broad stone band with a gold rim, an
  // inner ring of light and a shimmering veil (merged into one extra mesh)
  const ORB_Y = 0.215; // was 0.188, lifted over the thicker rail
  const veils: THREE.BufferGeometry[] = [];
  const matrix = new THREE.Matrix4();
  const portalAt = (t: number, radius: number) => {
    const p = path.getPointAt(t);
    axesAt(t);
    p.addScaledVector(up, ORB_Y - 0.02);
    euler.setFromRotationMatrix(basis.makeBasis(right, up, tangent));
    const at = { pos: p.toArray() as [number, number, number], rot: [euler.x, euler.y, euler.z] as [number, number, number] };
    batch.add(rail, new THREE.TorusGeometry(radius, 0.058, 10, 44), { ...at, scale: [1, 1, 0.55] });
    batch.add(gold, new THREE.TorusGeometry(radius + 0.056, 0.011, 5, 44), at);
    batch.add(light, new THREE.TorusGeometry(radius - 0.052, 0.011, 6, 44), at);
    // A small gold finial with a light at the crown of each portal
    const crown = p.clone().addScaledVector(up, radius + 0.075);
    batch.add(gold, new THREE.ConeGeometry(0.022, 0.06, 4), { pos: crown.toArray(), rot: at.rot });
    batch.add(light, new THREE.SphereGeometry(0.018, 10, 8), { pos: crown.addScaledVector(up, 0.045).toArray() });
    matrix.compose(p, new THREE.Quaternion().setFromEuler(euler), new THREE.Vector3(1, 1, 1));
    veils.push(new THREE.CircleGeometry(radius - 0.058, 40).applyMatrix4(matrix));
  };
  [0.026, 0.16, 0.36, 0.53, 0.70, 0.86].forEach((t, i) => portalAt(t, i === 0 ? 0.3 : 0.28));

  // Ribbed pylons beneath the rail that stop short of it: a light floats in
  // the gap, so the rail seems held up by nothing but that glow
  for (const t of [0.27, 0.45, 0.62, 0.78]) {
    const p = path.getPointAt(t);
    const height = p.y - RAIL_R - 0.36;
    if (height < 0.3) continue;
    batch.add(stone, new THREE.BoxGeometry(0.11, 0.05, 0.11), { pos: [p.x, 0.025, p.z], rot: [0, Math.PI / 4, 0] });
    ribbedObelisk(batch, style, p.x, p.z, 0.05, height - 0.05, 0.05);
    batch.add(light, new THREE.SphereGeometry(0.028, 12, 10), { pos: [p.x, p.y - RAIL_R - 0.11, p.z] });
  }
  // Small ribbed obelisks mark the four corners of the plot
  for (const [x, z] of [[-1.86, -1.36], [1.86, -1.36], [-1.86, 1.36], [1.86, 1.36]] as const) {
    batch.add(stone, new THREE.BoxGeometry(0.1, 0.04, 0.1), { pos: [x, 0.02, z], rot: [0, Math.PI / 4, 0] });
    ribbedObelisk(batch, style, x, z, 0.04, 0.34, 0.03);
  }

  // Floating stone slab on the south edge with a gold inlay, three lights
  // beneath it and two small obelisks framing the waiting train
  const padX = 0.6, padZ = 1.19, padY = 0.2;
  batch.add(stone, new THREE.BoxGeometry(1.44, 0.09, 0.42), { pos: [padX, padY, padZ] });
  batch.add(rib, new THREE.BoxGeometry(1.38, 0.025, 0.36), { pos: [padX, padY + 0.055, padZ] });
  batch.add(gold, new THREE.BoxGeometry(1.28, 0.006, 0.02), { pos: [padX, padY + 0.07, padZ + 0.13] });
  batch.add(stone, new THREE.BoxGeometry(1.2, 0.07, 0.3), { pos: [padX, padY - 0.07, padZ] });
  for (const dx of [-0.45, 0, 0.45]) {
    batch.add(light, new THREE.SphereGeometry(0.03, 10, 8), { pos: [padX + dx, padY - 0.15 - Math.abs(dx) * 0.05, padZ] });
  }
  for (const x of [padX - 0.6, padX + 0.6]) ribbedObelisk(batch, style, x, padZ + 0.08, padY + 0.068, 0.38, 0.036);
  batch.flushInto(root);

  const veil = new THREE.Mesh(mergeGeometries(veils, false)!, veilMaterial(style.glow));
  veils.forEach(g => g.dispose());
  veil.renderOrder = 3;
  veil.userData.noAO = true;
  root.add(veil);

  // Glass orbs as cars: the rider sits inside, on a gold cradle that hovers
  // over the rail with a small light beneath; the lead orb has a gold crown
  const ORB_R = 0.14; // was 0.132, all glass; now a pearl shell with a glass cap
  const cars = Array.from({ length: 3 }, (_, i) => {
    const car = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const cap = pearlOrb(parts, style.glass, ORB_R, ORB_Y);
    parts.add(gold, new THREE.CylinderGeometry(0.06, 0.04, 0.026, 12), { pos: [0, ORB_Y - ORB_R + 0.005, 0] });
    parts.add(light, new THREE.SphereGeometry(0.05, 14, 6), { pos: [0, ORB_Y - ORB_R - 0.004, 0], scale: [1, 0.2, 1.6] });
    if (i === 0) {
      parts.add(gold, new THREE.ConeGeometry(0.018, 0.05, 4), { pos: [0, ORB_Y + ORB_R + 0.02, 0] });
      parts.add(light, new THREE.SphereGeometry(0.015, 10, 8), { pos: [0, ORB_Y + ORB_R + 0.058, 0] });
    }
    parts.flushInto(car);
    car.add(cap);
    root.add(car);
    return car;
  });

  root.userData.nightLightOffset = new THREE.Vector3(padX, padY + 0.4, padZ);
  root.userData.nightLightColor = style.glow;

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
  setMotion(root, elapsed => {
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
  });
  for (const car of cars) {
    addSeat(root, { object: car, local: new THREE.Vector3(0, ORB_Y - 0.09, 0), face: new THREE.Vector3(0, 0, 1), pose: 'ride', gate });
  }
  return root;
}

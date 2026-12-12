import * as THREE from 'three';
import { addSeat, type SeatAnchor } from '../seats';
import { StaticGeometryBatcher, pastelMaterial, sharedLampMaterial } from './buildingBuilders';

// ---------------------------------------------------------------------------
// Flat rides: the swing ride (Kettenkarussell) and the teacups. Both stand
// still while Träumer climb in, run one cycle and come to rest again.
// ---------------------------------------------------------------------------

type Point = [number, number, number];

const CREAM = 0xffe6bc;
const NAVY = 0x33396b;
const PINK = 0xe981b9;
const AQUA = 0x74c9c4;
const APRICOT = 0xffa43e;
const LILAC = 0xb7a6eb;
const CORAL = 0xe75d50;
const PALETTES = [
  [CORAL, AQUA, APRICOT],
  [PINK, NAVY, AQUA],
  [APRICOT, LILAC, CORAL]
] as const;
const CUP_COLORS = [0xf6a9c4, 0x93d6cf, 0xffc98a, 0xc4b6f0, 0xf4968a];
const UP = new THREE.Vector3(0, 1, 0);
const lacquerCache = new Map<number, THREE.MeshPhysicalMaterial>();

function lacquer(color: number): THREE.MeshPhysicalMaterial {
  let material = lacquerCache.get(color);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.26, clearcoat: 0.78, clearcoatRoughness: 0.22, side: THREE.DoubleSide
    });
    lacquerCache.set(color, material);
  }
  return material;
}

function cylinder(
  batch: StaticGeometryBatcher, mat: THREE.Material, top: number, bottom: number, h: number, pos: Point, sides = 24
): void {
  batch.add(mat, new THREE.CylinderGeometry(top, bottom, h, sides), { pos });
}

function beam(
  batch: StaticGeometryBatcher, mat: THREE.Material, from: THREE.Vector3, to: THREE.Vector3, radius: number
): void {
  const delta = to.clone().sub(from);
  const rot = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize()));
  batch.add(mat, new THREE.CylinderGeometry(radius, radius, delta.length(), 5), {
    pos: from.clone().lerp(to, 0.5).toArray(), rot: [rot.x, rot.y, rot.z]
  });
}

function glow(batch: StaticGeometryBatcher, radius: number, pos: Point): void {
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(radius, 8, 6), { pos });
}

/** Four slim lantern posts in the corners of a 2×2 plot, outside everything that turns. */
function cornerLamps(batch: StaticGeometryBatcher, post: THREE.Material): void {
  for (const x of [-0.84, 0.84]) {
    for (const z of [-0.84, 0.84]) {
      cylinder(batch, pastelMaterial(NAVY), 0.052, 0.065, 0.05, [x, 0.025, z], 10);
      cylinder(batch, post, 0.016, 0.022, 0.46, [x, 0.27, z], 8);
      cylinder(batch, lacquer(CREAM), 0.044, 0.02, 0.03, [x, 0.505, z], 10);
      glow(batch, 0.046, [x, 0.55, z]);
    }
  }
}

const LOAD_TIME = 11;
/** Boarding closes this long before the start: the far seats are a walk away. */
const WALK_IN = 5;

/**
 * Loading, spinning up, running and slowing down, over and over. `travel` is
 * the distance covered so far in seconds at full speed; it never jumps, so a
 * ride comes to rest and later starts again from exactly where it stopped.
 */
export function rideCycle(seed: number, up: number, run: number, down: number) {
  const cycle = LOAD_TIME + up + run + down;
  const perCycle = up / 2 + run + down / 2;
  const offset = (seed % 97) * 0.37;
  let clock = 0;
  const phase = () => (clock + offset) % cycle;
  const gate: NonNullable<SeatAnchor['gate']> = {
    boarding: () => phase() < LOAD_TIME - WALK_IN,
    docked: () => phase() < LOAD_TIME,
    lap: () => Math.floor((clock + offset) / cycle)
  };
  // Integral of smoothstep from 0 to x
  const eased = (x: number) => x * x * x - x * x * x * x / 2;
  const at = (elapsed: number): { speed: number; travel: number } => {
    clock = elapsed;
    const t = phase() - LOAD_TIME;
    let speed = 0, travel = 0;
    if (t >= up + run) {
      const x = Math.min(1, (t - up - run) / down);
      speed = 1 - THREE.MathUtils.smoothstep(x, 0, 1);
      travel = up / 2 + run + down * (x - eased(x));
    } else if (t >= up) {
      speed = 1;
      travel = up / 2 + (t - up);
    } else if (t > 0) {
      speed = THREE.MathUtils.smoothstep(t / up, 0, 1);
      travel = up * eased(t / up);
    }
    return { speed, travel: gate.lap() * perCycle + travel };
  };
  return { gate, at };
}

export function buildSwingRide(seed: number): THREE.Group {
  const root = new THREE.Group();
  const [vivid, second, third] = PALETTES[seed % PALETTES.length];
  const rim = lacquer(vivid), inner = lacquer(second), accent = lacquer(third), trim = lacquer(CREAM);
  const dark = pastelMaterial(NAVY);
  const count = 10, attach = 0.52, chain = 0.98, restY = 1.28, lift = 0.27, maxTilt = 0.42;

  // Deck and the central tower
  const base = new StaticGeometryBatcher();
  cylinder(base, dark, 0.80, 0.84, 0.06, [0, 0.03, 0]);
  cylinder(base, trim, 0.77, 0.80, 0.025, [0, 0.07, 0]);
  base.add(rim, new THREE.TorusGeometry(0.60, 0.012, 6, 48), { pos: [0, 0.083, 0], rot: [-Math.PI / 2, 0, 0] });
  cylinder(base, rim, 0.19, 0.25, 0.14, [0, 0.15, 0], 12);
  cylinder(base, inner, 0.085, 0.13, 1.40, [0, 0.89, 0], 12);
  for (const y of [0.42, 0.70, 0.98]) cylinder(base, trim, 0.146 - y * 0.034, 0.148 - y * 0.034, 0.055, [0, y, 0], 12);
  cylinder(base, accent, 0.15, 0.12, 0.07, [0, 0.255, 0], 12);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    glow(base, 0.024, [Math.cos(a) * 0.71, 0.092, Math.sin(a) * 0.71]);
  }
  cornerLamps(base, rim);
  base.flushInto(root);

  // The crown turns and climbs the tower while it runs
  const crown = new THREE.Group();
  const top = new StaticGeometryBatcher();
  cylinder(top, trim, 0.16, 0.16, 0.12, [0, -0.02, 0], 12);
  top.add(rim, new THREE.TorusGeometry(attach + 0.07, 0.032, 6, 40), { pos: [0, 0.04, 0], rot: [-Math.PI / 2, 0, 0] });
  for (let i = 0; i < count; i++) {
    const step = Math.PI * 2 / count;
    top.add(i % 2 ? trim : inner, new THREE.CylinderGeometry(0.07, attach + 0.11, 0.25, 3, 1, true, i * step, step), {
      pos: [0, 0.17, 0]
    });
    const a = i * step;
    const dx = Math.cos(a), dz = Math.sin(a);
    beam(top, trim, new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(dx * attach, 0, dz * attach), 0.014);
    glow(top, 0.028, [dx * (attach + 0.10), 0.04, dz * (attach + 0.10)]);
    const mid = a + step / 2;
    top.add(accent, new THREE.SphereGeometry(0.052, 10, 6), {
      pos: [Math.cos(mid) * (attach + 0.09), 0.01, Math.sin(mid) * (attach + 0.09)], scale: [1, 0.75, 1]
    });
  }
  cylinder(top, accent, 0.05, 0.10, 0.07, [0, 0.32, 0], 12);
  cylinder(top, trim, 0.012, 0.012, 0.10, [0, 0.40, 0], 6);
  glow(top, 0.06, [0, 0.47, 0]);
  top.flushInto(crown);
  root.add(crown);

  // Chairs on chains, hinged at the rim: local +x points outwards, +z ahead
  const swings = Array.from({ length: count }, (_, i) => {
    const a = i * Math.PI * 2 / count;
    const arm = new THREE.Group();
    arm.position.set(Math.cos(a) * attach, 0, Math.sin(a) * attach);
    arm.rotation.y = -a;
    const swing = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = lacquer([second, third, vivid][i % 3]);
    for (const side of [-1, 1]) {
      beam(parts, trim, new THREE.Vector3(side * 0.022, 0, 0), new THREE.Vector3(side * 0.062, -chain + 0.01, 0), 0.0055);
      parts.add(paint, new THREE.BoxGeometry(0.012, 0.04, 0.095), { pos: [side * 0.064, -chain + 0.018, 0] });
    }
    parts.add(paint, new THREE.BoxGeometry(0.14, 0.024, 0.105), { pos: [0, -chain, 0] });
    parts.add(paint, new THREE.BoxGeometry(0.14, 0.085, 0.018), { pos: [0, -chain + 0.042, -0.052] });
    parts.add(trim, new THREE.BoxGeometry(0.012, 0.012, 0.105), { pos: [0, -chain - 0.018, 0] });
    parts.flushInto(swing);
    arm.add(swing);
    crown.add(arm);
    return swing;
  });

  const ride = rideCycle(seed, 3.5, 12, 4);
  const update = (elapsed: number) => {
    const { speed, travel } = ride.at(elapsed);
    crown.position.y = restY + lift * THREE.MathUtils.smoothstep(speed, 0, 0.8);
    crown.rotation.y = -travel * 1.2 - seed % 12;
    // Chains fly out with the square of the speed, with a slow wave running round
    swings.forEach((swing, i) => {
      swing.rotation.z = speed * speed * (maxTilt + Math.sin(travel * 1.7 + i * Math.PI * 0.4) * 0.035);
    });
  };
  setMotion(root, update);

  for (const swing of swings) {
    addSeat(root, {
      object: swing, local: new THREE.Vector3(0, -chain + 0.012, 0), face: new THREE.Vector3(0, 0, 1),
      pose: 'ride', gate: ride.gate
    });
  }
  return root;
}

/** Hands the animation to the scene and poses the ride as it is at rest or mid-run. */
function setMotion(root: THREE.Group, update: (elapsed: number) => void): void {
  root.userData.animateRide = update;
  update(0);
}

function teacup(paint: THREE.Material, trim: THREE.Material): THREE.Group {
  const cup = new THREE.Group();
  const parts = new StaticGeometryBatcher();
  const profile = [
    [0.001, 0.012], [0.135, 0.012], [0.19, 0.05], [0.228, 0.12], [0.245, 0.205],
    [0.222, 0.21], [0.205, 0.135], [0.17, 0.07], [0.12, 0.048], [0.001, 0.048]
  ].map(([r, y]) => new THREE.Vector2(r, y));
  parts.add(paint, new THREE.LatheGeometry(profile, 16), {});
  parts.add(trim, new THREE.TorusGeometry(0.234, 0.011, 6, 32), { pos: [0, 0.208, 0], rot: [-Math.PI / 2, 0, 0] });
  parts.add(trim, new THREE.TorusGeometry(0.222, 0.008, 5, 32), { pos: [0, 0.11, 0], rot: [-Math.PI / 2, 0, 0] });
  // Handle, bench and the little wheel the riders turn
  parts.add(paint, new THREE.TorusGeometry(0.062, 0.019, 6, 14, Math.PI * 1.3), {
    pos: [0.252, 0.125, 0], rot: [0, 0, -Math.PI * 0.65]
  });
  parts.add(trim, new THREE.TorusGeometry(0.135, 0.026, 6, 24), { pos: [0, 0.085, 0], rot: [-Math.PI / 2, 0, 0] });
  cylinder(parts, trim, 0.012, 0.018, 0.10, [0, 0.095, 0], 8);
  cylinder(parts, trim, 0.055, 0.055, 0.016, [0, 0.15, 0], 14);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + Math.PI / 8;
    parts.add(trim, new THREE.SphereGeometry(0.017, 7, 5), {
      pos: [Math.cos(a) * 0.226, 0.16, Math.sin(a) * 0.226]
    });
  }
  parts.flushInto(cup);
  return cup;
}

export function buildTeacups(seed: number): THREE.Group {
  const root = new THREE.Group();
  const [vivid, second, third] = PALETTES[seed % PALETTES.length];
  const rim = lacquer(vivid), inner = lacquer(second), accent = lacquer(third), trim = lacquer(CREAM);
  const count = 5, deckY = 0.13, ringRadius = 0.57;

  const base = new StaticGeometryBatcher();
  cylinder(base, pastelMaterial(NAVY), 0.93, 0.96, 0.07, [0, 0.035, 0], 40);
  cylinder(base, rim, 0.91, 0.93, 0.03, [0, 0.08, 0], 40);
  for (let i = 0; i < 20; i++) {
    const a = i * Math.PI / 10;
    glow(base, 0.022, [Math.cos(a) * 0.89, 0.102, Math.sin(a) * 0.89]);
  }
  cornerLamps(base, inner);
  base.flushInto(root);

  // The turning floor with a teapot in the middle
  const floor = new THREE.Group();
  const deck = new StaticGeometryBatcher();
  cylinder(deck, trim, 0.85, 0.86, 0.04, [0, deckY - 0.02, 0], 40);
  for (let i = 0; i < count * 2; i++) {
    const step = Math.PI / count;
    deck.add(i % 2 ? inner : accent, new THREE.CircleGeometry(0.80, 5, i * step, step), {
      pos: [0, deckY + 0.002 + (i % 2) * 0.001, 0], rot: [-Math.PI / 2, 0, 0]
    });
  }
  cylinder(deck, trim, 0.17, 0.20, 0.035, [0, deckY + 0.018, 0], 16);
  deck.add(rim, new THREE.SphereGeometry(0.17, 12, 8), { pos: [0, deckY + 0.17, 0], scale: [1, 0.88, 1] });
  deck.add(trim, new THREE.TorusGeometry(0.168, 0.011, 6, 28), { pos: [0, deckY + 0.17, 0], rot: [-Math.PI / 2, 0, 0] });
  cylinder(deck, accent, 0.075, 0.095, 0.03, [0, deckY + 0.325, 0], 14);
  glow(deck, 0.038, [0, deckY + 0.37, 0]);
  beam(deck, rim, new THREE.Vector3(0.13, deckY + 0.14, 0), new THREE.Vector3(0.27, deckY + 0.29, 0), 0.027);
  deck.add(rim, new THREE.TorusGeometry(0.065, 0.02, 6, 14, Math.PI * 1.2), {
    pos: [-0.15, deckY + 0.18, 0], rot: [0, 0, Math.PI * 0.4]
  });
  deck.flushInto(floor);
  root.add(floor);

  const cups = Array.from({ length: count }, (_, i) => {
    const a = i * Math.PI * 2 / count;
    const cup = teacup(lacquer(CUP_COLORS[(i + seed) % CUP_COLORS.length]), trim);
    cup.position.set(Math.cos(a) * ringRadius, deckY + 0.004, Math.sin(a) * ringRadius);
    floor.add(cup);
    return cup;
  });

  const ride = rideCycle(seed, 3, 12, 3.5);
  const update = (elapsed: number) => {
    const { travel } = ride.at(elapsed);
    floor.rotation.y = -travel * 0.62 - seed % 12;
    // Each cup turns at its own pace, every other one the opposite way
    cups.forEach((cup, i) => {
      cup.rotation.y = (i % 2 ? -1 : 1) * travel * (1.25 + ((i * 3) % 5) * 0.16) + i * 1.7 + seed % 7;
    });
  };
  setMotion(root, update);

  for (const cup of cups) {
    for (const side of [-1, 1]) {
      addSeat(root, {
        object: cup, local: new THREE.Vector3(side * 0.025, 0.115, side * 0.132), face: new THREE.Vector3(0, 0, -side),
        pose: 'ride', gate: ride.gate
      });
    }
  }
  return root;
}

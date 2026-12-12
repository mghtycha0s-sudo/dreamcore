import * as THREE from 'three';
import { surrealMode } from '../surrealFlag';
import {
  PAVING_HEIGHT, StaticGeometryBatcher, pastelMaterial, pavingMaterial, sharedLampMaterial, sharedWindowMaterial
} from './buildingBuilders';
import type { AdjacencyContext } from '../AdjacencyResolver';

type Point = [number, number, number];

const CREAM = 0xffe6bc;
// Booth body, roof and stripe, sign band
const ORIGINAL_ENTRANCE_PALETTES = [
  [0xf0a6c8, 0x74c9c4, 0x4a4a8a],
  [0x8fd6d0, 0xe981b9, 0x5a4684],
  [0xffc08a, 0xb7a6eb, 0x3d5a86]
] as const;
// Surreal-Test: rose, cream and pale gold instead of teal and navy
const SURREAL_ENTRANCE_PALETTES = [
  [0xf3a7bb, 0xf7bba0, 0xcf8796],
  [0xf7b49d, 0xeaa3b4, 0xc98a86],
  [0xffc9a0, 0xf3a7bb, 0xc57f94]
] as const;
const ORIGINAL_ENTRANCE_BASE_COLOR = 0x33396b;
const SURREAL_ENTRANCE_BASE_COLOR = 0xe9cb92;
const ORIGINAL_ENTRANCE_EDGE_COLOR = CREAM;
const SURREAL_ENTRANCE_EDGE_COLOR = 0xe9cb92;
// Fence: post feet and caps, the two bars, the little balls on the pickets
const ORIGINAL_FENCE_TRIM_COLOR = 0xb7a6eb;
const SURREAL_FENCE_TRIM_COLOR = 0xe9cb92;
const ORIGINAL_FENCE_RAIL_COLOR = 0xf0a6c8;
const SURREAL_FENCE_RAIL_COLOR = 0xffd9d4;
const ORIGINAL_FENCE_KNOB_COLOR = 0xf0a6c8;
const SURREAL_FENCE_KNOB_COLOR = 0xeeadb8;

const lacquerCache = new Map<number, THREE.MeshPhysicalMaterial>();
function lacquer(color: number): THREE.MeshPhysicalMaterial {
  let material = lacquerCache.get(color);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.3, clearcoat: 0.72, clearcoatRoughness: 0.24, side: THREE.DoubleSide
    });
    lacquerCache.set(color, material);
  }
  return material;
}

function box(batch: StaticGeometryBatcher, mat: THREE.Material, size: Point, pos: Point): void {
  batch.add(mat, new THREE.BoxGeometry(...size), { pos });
}

function cylinder(
  batch: StaticGeometryBatcher, mat: THREE.Material, top: number, bottom: number, h: number, pos: Point,
  segments = 12, turn = 0
): void {
  batch.add(mat, new THREE.CylinderGeometry(top, bottom, h, segments), { pos, rot: [0, turn, 0] });
}

function ball(batch: StaticGeometryBatcher, mat: THREE.Material, radius: number, pos: Point): void {
  batch.add(mat, new THREE.SphereGeometry(radius, 10, 8), { pos });
}

// ---------------------------------------------------------------------------
// Parkzaun
// ---------------------------------------------------------------------------

/** Local directions N, E, S, W. */
const DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

function fencePost(batch: StaticGeometryBatcher, x: number, z: number, strong: boolean): void {
  const height = strong ? 0.4 : 0.34;
  const radius = strong ? 0.04 : 0.028;
  const trim = surrealMode() ? SURREAL_FENCE_TRIM_COLOR : ORIGINAL_FENCE_TRIM_COLOR;
  cylinder(batch, pastelMaterial(CREAM), radius, radius * 1.12, height, [x, height / 2, z]);
  if (strong) cylinder(batch, pastelMaterial(trim), 0.058, 0.064, 0.045, [x, 0.023, z]);
  const cap = strong ? 0.056 : 0.04;
  ball(batch, lacquer(trim), cap, [x, height + cap * 0.55, z]);
}

function fenceArm(batch: StaticGeometryBatcher, dx: number, dz: number, length: number): void {
  // Surreal-Test: very light rails, so the thin railing does not read as brown wood from afar
  const surreal = surrealMode();
  const rail = surreal ? SURREAL_FENCE_RAIL_COLOR : ORIGINAL_FENCE_RAIL_COLOR;
  const knob = surreal ? SURREAL_FENCE_KNOB_COLOR : ORIGINAL_FENCE_KNOB_COLOR;
  for (const y of [0.12, 0.255]) {
    box(batch, lacquer(rail), [dx ? length : 0.022, 0.028, dz ? length : 0.022],
      [dx * length / 2, y, dz * length / 2]);
  }
  // Spaced so the rhythm carries over the tile edge into the next section
  for (let d = 0.2; d < length - 0.05; d += 0.2) {
    cylinder(batch, pastelMaterial(CREAM), 0.012, 0.012, 0.29, [dx * d, 0.165, dz * d], 8);
    ball(batch, lacquer(knob), 0.019, [dx * d, 0.315, dz * d]);
  }
}

/** Pastel railing that follows its neighbours: straight, corner, T, cross or end post. */
export function buildParkFence(_seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const rotation = adjacency?.rotation ?? 0;
  const arms = (adjacency?.fenceLinks ?? []).flatMap((length, side) =>
    length === null ? [] : [{ side: (side - rotation + 4) % 4, length }]);

  if (!arms.length) {
    // On its own: a short straight section that R can turn
    for (const side of [1, 3]) fenceArm(batch, DIRECTIONS[side][0], 0, 0.44);
    for (const x of [-0.44, 0.44]) fencePost(batch, x, 0, true);
    fencePost(batch, 0, 0, false);
  } else {
    for (const arm of arms) fenceArm(batch, DIRECTIONS[arm.side][0], DIRECTIONS[arm.side][1], arm.length);
    const straight = arms.length === 2 && Math.abs(arms[0].side - arms[1].side) === 2;
    fencePost(batch, 0, 0, !straight);
  }
  batch.flushInto(root);
  return root;
}

// ---------------------------------------------------------------------------
// Park-Eingangstor (3×1, the middle tile is the passage)
// ---------------------------------------------------------------------------

const ARCH_HALF = 1.38;
/** Quadratic arch edge: end height and the control point above the middle. */
const LOWER_EDGE = { end: 1.12, control: 1.88 };
const UPPER_EDGE = { end: 1.42, control: 2.3 };

function edgeY(edge: { end: number; control: number }, x: number): number {
  const t = x / (2 * ARCH_HALF) + 0.5;
  return edge.end + 2 * t * (1 - t) * (edge.control - edge.end);
}

function starShape(radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI / 2 + i * Math.PI / 5;
    const r = i % 2 ? radius * 0.45 : radius;
    const x = Math.cos(angle) * r, y = Math.sin(angle) * r;
    if (i) shape.lineTo(x, y);
    else shape.moveTo(x, y);
  }
  return shape;
}

function moonShape(radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, radius);
  shape.absarc(0, 0, radius, Math.PI / 2, Math.PI * 1.5, false);
  shape.quadraticCurveTo(-radius * 1.05, 0, 0, radius);
  return shape;
}

/** Flat glowing ornament on the front and back of the sign band. */
function emblem(batch: StaticGeometryBatcher, shape: () => THREE.Shape, x: number, y: number): void {
  for (const z of [-0.07, 0.052]) {
    batch.add(sharedLampMaterial,
      new THREE.ExtrudeGeometry(shape(), { depth: 0.018, bevelEnabled: false, curveSegments: 16 }), { pos: [x, y, z] });
  }
}

function ticketBooth(batch: StaticGeometryBatcher, x: number, body: number, roof: number): void {
  const turn = Math.PI / 8; // flat faces towards front and back
  box(batch, pavingMaterial(2), [0.9, 0.04, 0.82], [x, 0.02, 0]);
  cylinder(batch, pastelMaterial(surrealMode() ? SURREAL_ENTRANCE_BASE_COLOR : ORIGINAL_ENTRANCE_BASE_COLOR), 0.315, 0.325, 0.075, [x, 0.077, 0], 8, turn);
  cylinder(batch, lacquer(body), 0.29, 0.3, 0.5, [x, 0.36, 0], 8, turn);
  for (const face of [-1, 1]) {
    box(batch, pastelMaterial(CREAM), [0.2, 0.23, 0.016], [x, 0.39, face * 0.27]);
    box(batch, sharedWindowMaterial, [0.155, 0.185, 0.016], [x, 0.39, face * 0.278]);
    box(batch, pastelMaterial(CREAM), [0.25, 0.026, 0.07], [x, 0.275, face * 0.292]);
  }
  cylinder(batch, pastelMaterial(CREAM), 0.355, 0.39, 0.055, [x, 0.637, 0], 8, turn);
  cylinder(batch, lacquer(roof), 0.045, 0.37, 0.25, [x, 0.79, 0], 8, turn);
  ball(batch, sharedLampMaterial, 0.042, [x, 0.945, 0]);
}

export function buildParkEntrance(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const surreal = surrealMode();
  const [body, roof, band] = (surreal ? SURREAL_ENTRANCE_PALETTES : ORIGINAL_ENTRANCE_PALETTES)[seed % ORIGINAL_ENTRANCE_PALETTES.length];

  // Passage: paved like a path, with a cream threshold on either side
  box(batch, pavingMaterial(), [1, PAVING_HEIGHT, 1], [0, PAVING_HEIGHT / 2, 0]);
  for (const x of [-0.475, 0.475]) {
    box(batch, pastelMaterial(CREAM), [0.035, 0.014, 1], [x, PAVING_HEIGHT + 0.007, 0]);
  }

  for (const side of [-1, 1]) {
    ticketBooth(batch, side * 0.94, body, roof);
    const x = side * ARCH_HALF;
    cylinder(batch, pastelMaterial(surreal ? SURREAL_ENTRANCE_BASE_COLOR : ORIGINAL_ENTRANCE_BASE_COLOR), 0.095, 0.11, 0.11, [x, 0.055, 0]);
    cylinder(batch, lacquer(CREAM), 0.062, 0.074, 1.09, [x, 0.635, 0]);
    for (const y of [0.3, 0.72, 1.05]) cylinder(batch, lacquer(roof), 0.083, 0.083, 0.042, [x, y, 0]);
    ball(batch, sharedLampMaterial, 0.058, [x, UPPER_EDGE.end + 0.085, 0]);
  }

  // Sign band
  const board = new THREE.Shape();
  board.moveTo(-ARCH_HALF, LOWER_EDGE.end);
  board.quadraticCurveTo(0, LOWER_EDGE.control, ARCH_HALF, LOWER_EDGE.end);
  board.lineTo(ARCH_HALF, UPPER_EDGE.end);
  board.quadraticCurveTo(0, UPPER_EDGE.control, -ARCH_HALF, UPPER_EDGE.end);
  board.lineTo(-ARCH_HALF, LOWER_EDGE.end);
  batch.add(lacquer(band), new THREE.ExtrudeGeometry(board, { depth: 0.1, bevelEnabled: false, curveSegments: 40 }),
    { pos: [0, 0, -0.05] });
  for (const edge of [LOWER_EDGE, UPPER_EDGE]) {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-ARCH_HALF, edge.end, 0),
      new THREE.Vector3(0, edge.control, 0), new THREE.Vector3(ARCH_HALF, edge.end, 0));
    batch.add(lacquer(surreal ? SURREAL_ENTRANCE_EDGE_COLOR : ORIGINAL_ENTRANCE_EDGE_COLOR), new THREE.TubeGeometry(curve, 40, 0.036, 8), {});
    for (let i = 1; i < 14; i++) {
      const x = (i / 14 - 0.5) * 2 * ARCH_HALF;
      for (const z of [-0.062, 0.062]) ball(batch, sharedLampMaterial, 0.018, [x, edgeY(edge, x), z]);
    }
  }

  // Moon and stars instead of lettering
  const middle = (x: number) => (edgeY(LOWER_EDGE, x) + edgeY(UPPER_EDGE, x)) / 2;
  emblem(batch, () => moonShape(0.12), 0.03, middle(0));
  for (const [x, radius, lift] of [[0.3, 0.075, 0.015], [0.61, 0.052, -0.035], [0.9, 0.065, 0.02], [1.15, 0.038, -0.01]]) {
    for (const side of [-1, 1]) emblem(batch, () => starShape(radius), side * x, middle(x) + lift);
  }

  // A star on a thread over the passage and one lamp on the crown
  box(batch, lacquer(CREAM), [0.008, 0.14, 0.008], [0, edgeY(LOWER_EDGE, 0) - 0.07, 0]);
  batch.add(sharedLampMaterial, new THREE.ExtrudeGeometry(starShape(0.062), { depth: 0.024, bevelEnabled: false }),
    { pos: [0, edgeY(LOWER_EDGE, 0) - 0.17, -0.012] });
  ball(batch, sharedLampMaterial, 0.06, [0, edgeY(UPPER_EDGE, 0) + 0.075, 0]);

  batch.flushInto(root);
  root.userData.nightLightOffset = new THREE.Vector3(0, 0.95, 0.3);
  root.userData.nightLightColor = 0xffc08a;
  root.userData.nightLightPriority = 1;
  return root;
}

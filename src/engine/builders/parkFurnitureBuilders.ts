import * as THREE from 'three';
import {
  PAVING_HEIGHT, StaticGeometryBatcher, pastelMaterial, pavingMaterial, sharedLampMaterial, sharedWindowMaterial
} from './buildingBuilders';
import { buildDreamPathMesh } from './dreamPathBuilder';
import { addSeat } from '../seats';
import { benchRotation } from '../buildingRegistry';
import type { AdjacencyContext } from '../AdjacencyResolver';

// Amusement-park furniture: two stands, the queue rails, a bench and a lantern.
// Fronts face local +z (the side a path should lead to).

type Point = [number, number, number];

const CREAM = 0xffe6bc;
const NAVY = 0x33396b;
const LILAC = 0xb7a6eb;
const PINK = 0xf0a6c8;
const BLUE = 0x9fc6e8;
const MINT = 0x8fd6d0;
const PEACH = 0xffc08a;

const lacquerCache = new Map<number, THREE.MeshPhysicalMaterial>();
function lacquer(color: number): THREE.MeshPhysicalMaterial {
  let material = lacquerCache.get(color);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25 });
    lacquerCache.set(color, material);
  }
  return material;
}

const glassMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xd6eefa, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.26,
  depthWrite: false, side: THREE.DoubleSide
});

function box(batch: StaticGeometryBatcher, mat: THREE.Material, size: Point, pos: Point, rot?: Point): void {
  batch.add(mat, new THREE.BoxGeometry(...size), { pos, rot });
}

function cylinder(
  batch: StaticGeometryBatcher, mat: THREE.Material, top: number, bottom: number, h: number, pos: Point,
  segments = 10, rot?: Point
): void {
  batch.add(mat, new THREE.CylinderGeometry(top, bottom, h, segments), { pos, rot });
}

function ball(batch: StaticGeometryBatcher, mat: THREE.Material, radius: number, pos: Point): void {
  batch.add(mat, new THREE.SphereGeometry(radius, 10, 8), { pos });
}

function nightLight(group: THREE.Group, offset: Point, color: number, priority: number): void {
  group.userData.nightLightOffset = new THREE.Vector3(...offset);
  group.userData.nightLightColor = color;
  group.userData.nightLightPriority = priority;
}

// ---------------------------------------------------------------------------
// Imbissbude
// ---------------------------------------------------------------------------

// Body, awning stripe
const KIOSK_PALETTES = [[MINT, PINK], [PINK, MINT], [PEACH, LILAC]] as const;

export function buildSnackStand(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const [body, stripe] = KIOSK_PALETTES[seed % KIOSK_PALETTES.length];

  box(batch, pavingMaterial(2), [0.82, 0.03, 0.78], [0, 0.015, 0]);
  // Counter block, back wall and corner posts around the serving hatch
  box(batch, lacquer(body), [0.58, 0.14, 0.44], [0, 0.1, -0.04]);
  box(batch, pastelMaterial(CREAM), [0.66, 0.025, 0.16], [0, 0.182, 0.22]);
  box(batch, lacquer(body), [0.58, 0.25, 0.05], [0, 0.295, -0.235]);
  box(batch, sharedWindowMaterial, [0.42, 0.17, 0.012], [0, 0.3, -0.206]);
  box(batch, pastelMaterial(CREAM), [0.46, 0.016, 0.07], [0, 0.285, -0.17]);
  for (const x of [-0.27, 0.27]) {
    box(batch, pastelMaterial(CREAM), [0.04, 0.25, 0.04], [x, 0.295, 0.16]);
    box(batch, lacquer(body), [0.04, 0.25, 0.24], [x, 0.295, -0.1]);
  }
  box(batch, pastelMaterial(CREAM), [0.66, 0.05, 0.5], [0, 0.445, -0.04]);
  cylinder(batch, lacquer(body), 0.07, 0.22, 0.11, [0, 0.525, -0.04], 8, [0, Math.PI / 8, 0]);
  ball(batch, sharedLampMaterial, 0.045, [0, 0.61, -0.04]);

  // Striped awning with a scalloped hem
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.098;
    const mat = lacquer(i % 2 ? CREAM : stripe);
    box(batch, mat, [0.096, 0.018, 0.2], [x, 0.43, 0.29], [0.38, 0, 0]);
    cylinder(batch, mat, 0.048, 0.048, 0.014, [x, 0.388, 0.383], 10, [Math.PI / 2, 0, 0]);
  }

  // A few things on the counter: cups and soft buns
  for (const [x, color] of [[-0.18, PINK], [-0.11, BLUE]] as const) {
    cylinder(batch, lacquer(color), 0.024, 0.017, 0.055, [x, 0.222, 0.22]);
    cylinder(batch, pastelMaterial(CREAM), 0.004, 0.004, 0.045, [x + 0.006, 0.265, 0.22], 6, [0, 0, -0.25]);
  }
  for (const x of [0.1, 0.17]) {
    batch.add(pastelMaterial(PEACH), new THREE.SphereGeometry(0.032, 10, 8), { pos: [x, 0.212, 0.23], scale: [1, 0.65, 1] });
  }

  // Menu board without lettering: coloured dots and lines
  const lean: Point = [-0.16, -0.3, 0];
  box(batch, pastelMaterial(CREAM), [0.15, 0.2, 0.018], [0.34, 0.125, 0.3], lean);
  const board = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...lean)).setPosition(0.34, 0.125, 0.3);
  const onBoard = (x: number, y: number): Point => new THREE.Vector3(x, y, 0.012).applyMatrix4(board).toArray();
  box(batch, pastelMaterial(NAVY), [0.125, 0.175, 0.006], onBoard(0, 0), lean);
  [PINK, PEACH, BLUE].forEach((color, row) => {
    const y = 0.05 - row * 0.05;
    ball(batch, lacquer(color), 0.012, onBoard(-0.037, y));
    box(batch, pastelMaterial(CREAM), [0.056, 0.01, 0.005], onBoard(0.017, y), lean);
  });

  batch.flushInto(root);
  nightLight(root, [0, 0.4, 0.34], 0xffc08a, 1);
  return root;
}

// ---------------------------------------------------------------------------
// Zuckerwattestand
// ---------------------------------------------------------------------------

/** A soft cloud of overlapping puffs. */
function cloud(batch: StaticGeometryBatcher, color: number, [x, y, z]: Point, size: number): void {
  const mat = pastelMaterial(color);
  for (const [dx, dy, dz, r] of [
    [0, 0, 0, 1], [0.7, -0.15, 0.1, 0.7], [-0.7, -0.1, -0.1, 0.72], [0.1, 0.75, 0, 0.74], [-0.15, -0.1, 0.65, 0.65]
  ]) {
    ball(batch, mat, r * size, [x + dx * size, y + dy * size, z + dz * size]);
  }
}

export function buildCandyflossStand(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const body = seed % 2 ? BLUE : PINK;

  // Cart with two wheels and a push handle
  box(batch, lacquer(body), [0.48, 0.15, 0.32], [0, 0.155, 0.06]);
  box(batch, pastelMaterial(CREAM), [0.54, 0.024, 0.38], [0, 0.242, 0.06]);
  for (const x of [-0.265, 0.265]) {
    batch.add(lacquer(LILAC), new THREE.TorusGeometry(0.09, 0.016, 8, 20), { pos: [x, 0.106, 0.08], rot: [0, Math.PI / 2, 0] });
    for (const angle of [0, Math.PI / 3, -Math.PI / 3]) {
      box(batch, pastelMaterial(CREAM), [0.012, 0.17, 0.012], [x, 0.106, 0.08], [angle, 0, 0]);
    }
    ball(batch, lacquer(PEACH), 0.022, [x, 0.106, 0.08]);
  }
  box(batch, pastelMaterial(CREAM), [0.024, 0.12, 0.024], [0, 0.06, -0.06]);
  for (const x of [-0.16, 0.16]) box(batch, lacquer(LILAC), [0.016, 0.016, 0.14], [x, 0.22, -0.18]);
  cylinder(batch, lacquer(LILAC), 0.016, 0.016, 0.34, [0, 0.22, -0.25], 8, [0, 0, Math.PI / 2]);

  // The big glass bowl with spun sugar inside
  cylinder(batch, pastelMaterial(CREAM), 0.095, 0.11, 0.035, [-0.08, 0.27, 0.06], 16);
  batch.add(lacquer(CREAM), new THREE.TorusGeometry(0.16, 0.009, 8, 32), { pos: [-0.08, 0.4, 0.06], rot: [Math.PI / 2, 0, 0] });
  cloud(batch, 0xffc4e0, [-0.08, 0.312, 0.06], 0.052);

  // Finished sticks standing in a rack
  [[0.15, 0.46, -0.04, PINK], [0.2, 0.4, 0.1, BLUE], [0.12, 0.38, 0.19, 0xffc4e0], [0.07, 0.52, -0.07, BLUE]]
    .forEach(([x, y, z, color]) => {
      cylinder(batch, pastelMaterial(CREAM), 0.006, 0.006, y - 0.24, [x, (y + 0.24) / 2, z], 6);
      cloud(batch, color, [x, y, z], 0.04);
    });

  // Lamp on a slender post
  cylinder(batch, lacquer(LILAC), 0.012, 0.016, 0.42, [-0.235, 0.46, -0.09], 8);
  cylinder(batch, lacquer(body), 0.022, 0.075, 0.05, [-0.235, 0.725, -0.09], 12);
  ball(batch, sharedLampMaterial, 0.042, [-0.235, 0.68, -0.09]);

  batch.flushInto(root);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), glassMaterial);
  bowl.scale.y = 0.9;
  bowl.position.set(-0.08, 0.4, 0.06);
  root.add(bowl);
  nightLight(root, [-0.235, 0.68, 0.02], 0xffc2e0, 1);
  return root;
}

// ---------------------------------------------------------------------------
// Schlangengitter (a path tile with queue-line rails)
// ---------------------------------------------------------------------------

/** Grid sides N, E, S, W; bit = 1 << index. */
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
/** Half width of the lane between the rails. */
const LANE = 0.34;

/** Which tile sides the lane runs through. */
function queueOpenings(adjacency?: AdjacencyContext): number {
  const queue = adjacency?.sameTypeMask ?? 0;
  const path = adjacency?.pathConnectMask ?? 0;
  const bits = (mask: number) => SIDES.reduce((n, _, side) => n + ((mask >> side) & 1), 0);
  if (!bits(queue)) {
    if (bits(path) > 1) return path;
    const alongZ = path & 5 ? true : path & 10 ? false : (adjacency?.rotation ?? 0) % 2 === 1;
    return alongZ ? 5 : 10;
  }
  if (bits(queue) > 1) return queue;
  // End of the line: continue straight, or turn towards the path that leads on
  const opposite = ((queue << 2) | (queue >> 2)) & 15;
  const others = path & ~queue;
  return queue | ((others & opposite) || (others & -others) || opposite);
}

function rail(batch: StaticGeometryBatcher, x: number, z: number, length: number, alongX: boolean): void {
  for (const [y, color] of [[0.105, PINK], [0.18, CREAM]] as const) {
    box(batch, lacquer(color), [alongX ? length : 0.018, 0.018, alongX ? 0.018 : length], [x, y, z]);
  }
}

function railPost(batch: StaticGeometryBatcher, x: number, z: number): void {
  cylinder(batch, pastelMaterial(CREAM), 0.016, 0.02, 0.17, [x, 0.12, z], 8);
  ball(batch, lacquer(LILAC), 0.028, [x, 0.215, z]);
}

export function buildQueueRail(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  // The tile keeps its paving; four queue tiles must not grow a plaza centrepiece
  const root = buildDreamPathMesh(seed, 1, adjacency && {
    ...adjacency, cluster2x2: { ...adjacency.cluster2x2, isPartOf2x2: false, isAnchor: false }
  });
  const rails = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const open = queueOpenings(adjacency);
  const stairs = adjacency?.stairUpMask ?? 0;

  SIDES.forEach(([dx, dz], side) => {
    if (!(open & (1 << side))) {
      // Closed side: one rail across, with a post in the middle
      rail(batch, dx * LANE, dz * LANE, LANE * 2 + 0.018, dz !== 0);
      railPost(batch, dx * LANE, dz * LANE);
    } else if (!(stairs & (1 << side))) {
      // Open side: the lane runs on to the tile edge (stairs bring their own walls)
      const mid = (LANE + 0.5) / 2;
      for (const s of [-LANE, LANE]) {
        rail(batch, dx * mid - dz * s, dz * mid + dx * s, 0.5 - LANE, dx !== 0);
      }
    }
  });
  for (const x of [-LANE, LANE]) for (const z of [-LANE, LANE]) railPost(batch, x, z);
  batch.flushInto(rails);

  // Like the paving, the rails follow the grid whatever the placed rotation says
  const angle = (adjacency?.rotation ?? 0) * Math.PI / 2;
  const up = new THREE.Vector3(0, 1, 0);
  for (const mesh of [...rails.children]) {
    mesh.position.applyAxisAngle(up, angle);
    mesh.rotateOnWorldAxis(up, angle);
    root.add(mesh);
  }
  return root;
}

// ---------------------------------------------------------------------------
// Parkbank
// ---------------------------------------------------------------------------

export function buildParkBench(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const bench = new THREE.Group();
  let root = bench;
  const pathSides = adjacency?.benchPathSides;
  if (adjacency && pathSides !== undefined) {
    // On a path: keep the paving and set the bench to an edge, out of the way
    root = buildDreamPathMesh(seed, 1, {
      ...adjacency, sameTypeMask: 0, cluster2x2: { ...adjacency.cluster2x2, isPartOf2x2: false, isAnchor: false }
    });
    const turn = benchRotation(adjacency.rotation, pathSides) - adjacency.rotation;
    bench.rotation.y = -turn * Math.PI / 2;
    bench.position.set(0, 0, -0.23).applyAxisAngle(new THREE.Vector3(0, 1, 0), bench.rotation.y);
    bench.position.y = PAVING_HEIGHT;
    root.add(bench);
  }
  const batch = new StaticGeometryBatcher();
  const wood = [PINK, MINT, PEACH][seed % 3];

  for (let i = 0; i < 3; i++) {
    box(batch, lacquer(wood), [0.62, 0.022, 0.052], [0, 0.074, -0.17 + i * 0.062]);
  }
  for (const y of [0.135, 0.19]) box(batch, lacquer(wood), [0.62, 0.042, 0.02], [0, y, -0.205], [-0.14, 0, 0]);
  for (const x of [-0.31, 0.31]) {
    for (const z of [-0.19, -0.03]) box(batch, lacquer(LILAC), [0.024, 0.074, 0.024], [x, 0.037, z]);
    box(batch, lacquer(LILAC), [0.024, 0.2, 0.024], [x, 0.14, -0.213], [-0.14, 0, 0]);
    box(batch, lacquer(LILAC), [0.026, 0.05, 0.022], [x, 0.1, -0.035]);
    box(batch, pastelMaterial(CREAM), [0.034, 0.018, 0.19], [x, 0.133, -0.11]);
    ball(batch, lacquer(LILAC), 0.024, [x, 0.14, -0.015]);
  }
  batch.flushInto(bench);

  for (const x of [-0.15, 0.15]) {
    addSeat(root, { object: bench, local: new THREE.Vector3(x, 0.11, -0.1), face: new THREE.Vector3(0, 0, 1), pose: 'sit' });
  }
  return root;
}

// ---------------------------------------------------------------------------
// Parklaterne
// ---------------------------------------------------------------------------

export function buildParkLantern(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const accent = [LILAC, MINT, PINK][seed % 3];

  cylinder(batch, pastelMaterial(NAVY), 0.07, 0.085, 0.04, [0, 0.02, 0], 12);
  cylinder(batch, lacquer(accent), 0.045, 0.062, 0.06, [0, 0.07, 0], 12);
  cylinder(batch, lacquer(CREAM), 0.018, 0.028, 0.56, [0, 0.38, 0], 8);
  ball(batch, lacquer(accent), 0.034, [0, 0.42, 0]);
  cylinder(batch, lacquer(accent), 0.075, 0.032, 0.036, [0, 0.675, 0], 6);
  cylinder(batch, sharedLampMaterial, 0.068, 0.058, 0.11, [0, 0.748, 0], 6);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    box(batch, lacquer(accent), [0.01, 0.118, 0.01], [Math.sin(a) * 0.066, 0.748, Math.cos(a) * 0.066]);
  }
  cylinder(batch, lacquer(accent), 0.018, 0.105, 0.07, [0, 0.838, 0], 6);
  ball(batch, sharedLampMaterial, 0.022, [0, 0.89, 0]);

  batch.flushInto(root);
  nightLight(root, [0, 0.75, 0], 0xffc08a, 1.5);
  return root;
}

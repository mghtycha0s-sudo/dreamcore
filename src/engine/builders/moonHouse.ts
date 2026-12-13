import * as THREE from 'three';
import { TERRACE_STEP } from '../../state/worldState';
import { orbMaterial, pastelMaterial, sharedLampMaterial, sharedWindowMaterial, type StaticGeometryBatcher } from './buildingBuilders';
import { moonBrass, stationRose } from './stationArchitecture';

type Point = [number, number, number];
const YAW = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
const DEPTH = 0.105;
const HALF_PANEL = 0.20;
const EYE = 0.26;

// The roof carries much of the colour from the isometric camera. Alternate
// warm and cool schemes so a single click makes a visible difference.
const MOON_PALETTES = [
  { name: 'Vanille',      wall: 0xf6e3cb, roof: 0xf6ead6, accent: 0xab6373 },
  { name: 'Lagune',       wall: 0x65c9c4, roof: 0xace2d9, accent: 0x346378 },
  { name: 'Aprikose',     wall: 0xf5a473, roof: 0xffc99c, accent: 0x9b5162 },
  { name: 'Flieder',      wall: 0xb091dd, roof: 0xd7bbf0, accent: 0x6a508a },
  { name: 'Mimose',       wall: 0xeec55d, roof: 0xf9df8c, accent: 0x995d50 },
  { name: 'Himmelblau',   wall: 0x7db5e6, roof: 0xb3d9f4, accent: 0x4c5787 },
  { name: 'Kirschblüte',  wall: 0xf195b4, roof: 0xffc3d2, accent: 0x953e67 },
  { name: 'Salbei',       wall: 0x95bd90, roof: 0xc3dba7, accent: 0x436a62 },
  { name: 'Koralle',      wall: 0xe47369, roof: 0xfba797, accent: 0x873f59 },
  { name: 'Blauregen',    wall: 0x8089d7, roof: 0xaeb4ef, accent: 0x48467b },
  { name: 'Malve',        wall: 0xbe769f, roof: 0xe4a7cb, accent: 0x723e68 },
  { name: 'Mitternacht',  wall: 0x455483, roof: 0x727fad, accent: 0x302d59 }
] as const;

/** The stored building seed advances by one when cycling a facade. */
export function moonPalette(seed: number) {
  const count = MOON_PALETTES.length;
  return MOON_PALETTES[((Math.trunc(seed) % count) + count) % count];
}

/** Plan in facade coordinates. Only round corners with two exposed walls.
 * The recess receives a separate front panel with a real circular opening. */
export function moonSlab(edges: number[], height: number, front = 2, opening?: number): THREE.BufferGeometry {
  const [f, l, b, r] = [0, 1, 2, 3].map(i => edges[(front + i) % 4]);
  const radius = Math.min(0.13, (l + r) * 0.5 - HALF_PANEL - 0.012);
  const corner = (x: number, z: number) => x >= 0.5 || z >= 0.5 ? 0 : radius;
  const fl = corner(l, f), fr = corner(r, f), br = corner(r, b), bl = corner(l, b);
  const plan = new THREE.Shape();
  plan.moveTo(-l + fl, -f);
  if (opening !== undefined) {
    plan.lineTo(opening - HALF_PANEL, -f);
    plan.lineTo(opening - HALF_PANEL, -f + DEPTH);
    plan.lineTo(opening + HALF_PANEL, -f + DEPTH);
    plan.lineTo(opening + HALF_PANEL, -f);
  }
  plan.lineTo(r - fr, -f);
  if (fr) plan.quadraticCurveTo(r, -f, r, -f + fr);
  plan.lineTo(r, b - br);
  if (br) plan.quadraticCurveTo(r, b, r - br, b);
  plan.lineTo(-l + bl, b);
  if (bl) plan.quadraticCurveTo(-l, b, -l, b - bl);
  plan.lineTo(-l, -f + fl);
  if (fl) plan.quadraticCurveTo(-l, -f, -l + fl, -f);
  return new THREE.ExtrudeGeometry(plan, { depth: height, bevelEnabled: false, curveSegments: 6 })
    .rotateX(-Math.PI / 2).rotateY(YAW[front]);
}

export function addMoonRoom(batch: StaticGeometryBatcher, host: THREE.Group, wall: THREE.Material,
  edges: number[], front: number, y: number, entry: boolean, seed: number): void {
  const yaw = YAW[front], f = edges[front];
  const l = edges[(front + 1) % 4], r = edges[(front + 3) % 4];
  const mid = (r - l) * 0.5;
  const span = l + r;
  const wide = entry && span >= 0.78;
  const x = mid - (wide ? 0.091 : 0);
  const at = (u: number, h: number, z = 0): Point =>
    [u * Math.cos(yaw) + (f + z) * Math.sin(yaw), y + h, (f + z) * Math.cos(yaw) - u * Math.sin(yaw)];
  const rot: Point = [0, yaw, 0];
  batch.add(wall, moonSlab(edges, TERRACE_STEP, front, x), { pos: [0, y, 0] });

  const panel = new THREE.Shape();
  panel.moveTo(-HALF_PANEL, 0);
  panel.lineTo(HALF_PANEL, 0);
  panel.lineTo(HALF_PANEL, TERRACE_STEP);
  panel.lineTo(-HALF_PANEL, TERRACE_STEP);
  const hole = new THREE.Path();
  hole.absarc(0, EYE, 0.178, 0, Math.PI * 2, true);
  panel.holes.push(hole);
  batch.add(wall, new THREE.ExtrudeGeometry(panel, { depth: DEPTH, bevelEnabled: false, curveSegments: 18 }),
    { pos: at(x, 0, -DEPTH), rot });
  const gold = moonBrass();
  batch.add(gold, new THREE.TorusGeometry(0.18, 0.011, 6, 36), { pos: at(x, EYE, 0.004), rot });
  batch.add(pastelMaterial(0x814969), new THREE.CircleGeometry(0.178, 36), { pos: at(x, EYE, -0.102), rot });
  batch.add(stationRose(), new THREE.CircleGeometry(0.146, 32), { pos: at(x, EYE, -0.099), rot });
  // An off-centre, open orbit inside the reveal, with a pearl in front of it.
  batch.add(gold, new THREE.TorusGeometry(0.134, 0.006, 5, 28, Math.PI * 1.36).rotateZ(1.63),
    { pos: at(x, EYE, -0.068), rot });
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 10), orbMaterial(0xffbb95));
  pearl.position.set(...at(x, EYE, -0.024));
  pearl.userData.instanceKind = 'moon-house-pearl';
  pearl.userData.isFloatingOrb = true;
  pearl.userData.baseY = pearl.position.y;
  pearl.userData.orbPhase = (seed % 628) / 100 + y * 4;
  host.add(pearl);

  if (wide) {
    const door = mid + 0.213;
    const arch = new THREE.Shape();
    arch.moveTo(-0.078, 0);
    arch.lineTo(-0.078, 0.223);
    arch.absarc(0, 0.223, 0.078, Math.PI, 0, true);
    arch.lineTo(0.078, 0);
    batch.add(pastelMaterial(moonPalette(seed).accent), new THREE.ShapeGeometry(arch, 10), { pos: at(door, 0.035, 0.004), rot });
    batch.add(gold, new THREE.TorusGeometry(0.078, 0.009, 5, 16, Math.PI), { pos: at(door, 0.258, 0.009), rot });
    batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.033, 0.14, 0.012), { pos: at(door, 0.212, 0.01), rot });
    batch.add(gold, new THREE.BoxGeometry(0.18, 0.015, 0.07), { pos: at(door, 0.044, 0.03), rot });
  }
}

/** The low opal skylight keeps the moon motif visible in the overhead view. */
export function addMoonSkylight(batch: StaticGeometryBatcher, y: number): void {
  batch.add(moonBrass(), new THREE.CylinderGeometry(0.22, 0.235, 0.032, 32), { pos: [0, y + 0.023, 0] });
  batch.add(stationRose(), new THREE.SphereGeometry(0.21, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    { pos: [0, y + 0.038, 0], scale: [1, 0.44, 1] });
  batch.add(moonBrass(), new THREE.TorusGeometry(0.286, 0.008, 5, 36, Math.PI * 1.55),
    { pos: [0, y + 0.014, 0], rot: [-Math.PI / 2, 0, 0] });
}

// ---------------------------------------------------------------------------
// Mondarkaden: a straight row of three or more one-storey moon houses
// ---------------------------------------------------------------------------
// The row shares one light plaster front with soft arches on the tile rhythm,
// a thin rose-gold line above them and a continuous roof lip. Each house keeps
// its own palette on the recessed wall, the back, the ends and the roof. Only
// the centre house lifts its arch and floats a pearl under it.

const ARCADE_FACE = 0.05;
const ARCADE_PLASTER = 0xfbf0e4;
const ARCH_HALF = 0.31;

function archOpening(a: number, spring: number, rise: number): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = Math.PI * (1 - i / 20);
    points.push(new THREE.Vector3(a * Math.cos(t), spring + rise * Math.sin(t), 0));
  }
  return points;
}

/**
 * Builds the arcade front of one module. `full` are the module's outer extents
 * (0.5 where the row continues), `recess` the stepped-back wall line on the front.
 * Returns the night light position in module coordinates.
 */
export function addMoonArcade(batch: StaticGeometryBatcher, host: THREE.Group, full: number[], recess: number,
  front: number, centre: boolean, seed: number, y = 0): THREE.Vector3 {
  const yaw = YAW[front], f = full[front];
  const l = full[(front + 1) % 4], r = full[(front + 3) % 4];
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const at = (u: number, h: number, depth: number): Point =>
    [u * cos + depth * sin, y + h, depth * cos - u * sin];
  const rot: Point = [0, yaw, 0];
  const plaster = pastelMaterial(ARCADE_PLASTER);
  const gold = moonBrass();
  const top = TERRACE_STEP - 0.034;
  const a = centre ? 0.33 : ARCH_HALF;
  const spring = centre ? 0.21 : 0.17;
  const rise = centre ? 0.205 : 0.17;

  // One plaster face with a soft arch, flush with its neighbours so the piers join.
  const face = new THREE.Shape();
  face.moveTo(-l, 0);
  face.lineTo(-a, 0);
  for (const p of archOpening(a, spring, rise)) face.lineTo(p.x, p.y);
  face.lineTo(a, 0);
  face.lineTo(r, 0);
  face.lineTo(r, top);
  face.lineTo(-l, top);
  face.closePath();
  batch.add(plaster, new THREE.ExtrudeGeometry(face, { depth: ARCADE_FACE, bevelEnabled: false }),
    { pos: at(0, 0, f - ARCADE_FACE), rot });

  // The thin rose-gold line runs on through the whole row above the arches.
  batch.add(gold, new THREE.BoxGeometry(l + r, 0.015, 0.01), { pos: at((r - l) / 2, 0.44, f + 0.004), rot });

  // A row end closes the gallery with a solid pier back to the recessed wall.
  const gallery = f - recess;
  for (const [edge, sign] of [[l, -1], [r, 1]] as const) {
    if (edge >= 0.5) continue;
    const width = edge - a + 0.01;
    batch.add(plaster, new THREE.BoxGeometry(width, top, gallery),
      { pos: at(sign * (edge - width / 2), top / 2, recess + gallery / 2 - 0.001), rot });
  }

  const back = (u: number, h: number, out = 0.004) => at(u, h, recess + out);
  if (!centre) {
    // A quiet arched door, a lit fanlight and one small lamp under the crown.
    const door = new THREE.Shape();
    door.moveTo(-0.072, 0);
    door.lineTo(-0.072, 0.19);
    door.absarc(0, 0.19, 0.072, Math.PI, 0, true);
    door.lineTo(0.072, 0);
    batch.add(pastelMaterial(moonPalette(seed).accent), new THREE.ShapeGeometry(door, 10), { pos: back(0, 0.04), rot });
    batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.03, 0.12, 0.012), { pos: back(0, 0.19, 0.01), rot });
    batch.addRepeated(sharedLampMaterial, new THREE.SphereGeometry(0.02, 8, 6),
      { pos: at(0, spring + rise - 0.05, recess + gallery * 0.45) });
    return new THREE.Vector3(...at(0, 0.2, f - 0.02));
  }

  // The centre: a gold-rimmed higher arch, the moon eye on the back wall and a floating pearl.
  batch.add(gold, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archOpening(a + 0.006, spring, rise + 0.006)), 24, 0.009, 5),
    { pos: at(0, 0, f + 0.004), rot });
  batch.add(pastelMaterial(0x814969), new THREE.CircleGeometry(0.16, 32), { pos: back(0, 0.25, 0.002), rot });
  batch.add(stationRose(), new THREE.CircleGeometry(0.13, 32), { pos: back(0, 0.25, 0.005), rot });
  batch.add(gold, new THREE.TorusGeometry(0.162, 0.008, 5, 32), { pos: back(0, 0.25, 0.006), rot });
  batch.add(gold, new THREE.TorusGeometry(0.105, 0.006, 5, 28, Math.PI * 1.36).rotateZ(1.63),
    { pos: at(0, 0.25, recess + gallery * 0.55), rot });
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 12), orbMaterial(0xffbb95));
  pearl.position.set(...at(0, 0.25, recess + gallery * 0.55));
  pearl.userData.instanceKind = 'moon-house-pearl';
  pearl.userData.isFloatingOrb = true;
  pearl.userData.baseY = pearl.position.y;
  pearl.userData.orbPhase = (seed % 628) / 100;
  host.add(pearl);
  return new THREE.Vector3(...at(0, 0.25, f - 0.02));
}

/** The shared roof lip along the front and back of a Mondarkaden row. */
export function addMoonArcadeLip(batch: StaticGeometryBatcher, top: number[], overhang: number[],
  front: number, roofY: number): void {
  const plaster = pastelMaterial(ARCADE_PLASTER);
  for (const side of [front, (front + 2) % 4]) {
    const l = (side + 1) % 4, r = (side + 3) % 4;
    // Stop short of a rounded row-end corner, run flush where the row continues.
    const lo = top[l] >= 0.5 ? top[l] : top[l] - 0.13;
    const hi = top[r] >= 0.5 ? top[r] : top[r] - 0.13;
    const yaw = YAW[side], depth = top[side] + overhang[side] - 0.014;
    const u = (hi - lo) / 2;
    batch.add(plaster, new THREE.BoxGeometry(lo + hi, 0.034, 0.028), {
      pos: [u * Math.cos(yaw) + depth * Math.sin(yaw), roofY + 0.025, depth * Math.cos(yaw) - u * Math.sin(yaw)],
      rot: [0, yaw, 0]
    });
  }
}

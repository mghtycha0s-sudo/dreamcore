import * as THREE from 'three';
import { TERRACE_STEP } from '../../state/worldState';
import { orbMaterial, pastelMaterial, sharedWindowMaterial, type StaticGeometryBatcher } from './buildingBuilders';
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

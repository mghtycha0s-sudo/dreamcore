import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AdjacencyContext } from '../AdjacencyResolver';
import type { PrismaJoint } from '../shaders/prismaFusion';
import { pastelMaterial, sharedLampMaterial, sharedWindowMaterial, type StaticGeometryBatcher } from './buildingBuilders';
import { moonBrass, moonStone, stationGlazing, stationRose } from './stationArchitecture';

type Point = [number, number, number];
type Batch = StaticGeometryBatcher;
type Roof = NonNullable<AdjacencyContext['sharedRoof']>;
const YAW = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];

/** Place a portico in grid coordinates. Full half-fields meet without an
 * end wall. A free end returns to the recessed shop or apartment wall. */
export function addPortico(batch: Batch, edges: number[], side: number, base: number,
  recess: number, kind: 'home' | 'shop' | 'loggia', prismaJoint: PrismaJoint): void {
  const yaw = YAW[side], rot: Point = [0, yaw, 0];
  const face = edges[side];
  const left = edges[(side + 1) % 4], right = edges[(side + 3) % 4];
  const at = (u: number, y: number, z: number): Point =>
    [u * Math.cos(yaw) + z * Math.sin(yaw), base + y, z * Math.cos(yaw) - u * Math.sin(yaw)];
  const stone = moonStone(), gold = moonBrass();
  const shop = kind === 'shop', loggia = kind === 'loggia';
  const span = shop ? 0.365 : 0.322;
  const spring = shop ? 0.298 : 0.231;
  const curve = new THREE.Shape();
  curve.moveTo(-left, 0);
  curve.lineTo(-span, 0);
  curve.lineTo(-span, spring);
  curve.absellipse(0, spring, span, 0.408 - spring, Math.PI, 0, true, 0);
  curve.lineTo(span, 0);
  curve.lineTo(right, 0);
  curve.lineTo(right, 0.471);
  curve.lineTo(-left, 0.471);
  curve.closePath();
  batch.add(stone, new THREE.ExtrudeGeometry(curve, { depth: 0.052, bevelEnabled: false, curveSegments: 10 }),
    { pos: at(0, 0, face - 0.052), rot, prismaJoint });
  for (const [extent, sign] of [[left, -1], [right, 1]]) {
    if (extent >= 0.5) continue;
    const w = extent - span;
    batch.add(stone, new THREE.BoxGeometry(w, 0.47, recess - 0.046),
      { pos: at(sign * (extent - w / 2), 0.235, face - (recess + 0.055) / 2), rot, prismaJoint });
  }
  const line = (material: THREE.Material, w: number, h: number, d: number, y: number, z: number) =>
    batch.add(material, new THREE.BoxGeometry(w, h, d), { pos: at(0, y, z), rot });
  batch.add(gold, new THREE.BoxGeometry(left + right, 0.012, 0.01),
    { pos: at((right - left) / 2, 0.462, face + 0.003), rot, prismaJoint });
  if (shop) return;
  // The door is in the shade of the vault, at the rear of a real recess.
  const rear = face - recess;
  line(pastelMaterial(0x865773), 0.16, 0.29, 0.022, 0.172, rear + 0.009);
  line(sharedWindowMaterial, 0.107, 0.231, 0.018, 0.184, rear + 0.023);
  for (const x of [-0.185, 0.185]) {
    batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.071, 0.17, 0.02), { pos: at(x, 0.206, rear + 0.008), rot });
  }
  if (loggia) {
    line(stone, 2 * span, 0.048, recess + 0.05, 0.023, face - recess / 2);
    line(stationRose(), 2 * span, 0.092, 0.018, 0.089, face - 0.019);
    line(gold, 2 * span, 0.012, 0.027, 0.14, face - 0.019);
  } else {
    batch.addRepeated(sharedLampMaterial, new THREE.SphereGeometry(0.025, 10, 7), { pos: at(0, 0.349, rear + 0.07) });
  }
}

/** The glass shader takes world space from modelMatrix. Keep each light
 * in a single mesh outside the opaque building batches. */
function addGlass(host: THREE.Group, geometry: THREE.BufferGeometry, opal = true): void {
  const glass = new THREE.Mesh(geometry, stationGlazing(opal));
  glass.userData.noAO = true;
  glass.renderOrder = 2;
  host.add(glass);
}

/** A larger sibling of the moon house skylight. An opal shell shelters
 * a rose-coloured half sphere. The outer track stays below the roof garden. */
function addGardenDome(batch: Batch, host: THREE.Group, x: number, y: number, z: number): void {
  const gold = moonBrass();
  batch.add(moonStone(), new THREE.CylinderGeometry(0.407, 0.428, 0.062, 40), { pos: [x, y + 0.046, z] });
  batch.add(gold, new THREE.CylinderGeometry(0.39, 0.39, 0.026, 40), { pos: [x, y + 0.083, z] });
  batch.add(stationRose(), new THREE.SphereGeometry(0.359, 32, 9, 0, Math.PI * 2, 0, Math.PI / 2),
    { pos: [x, y + 0.096, z], scale: [1, 0.47, 1] });
  addGlass(host, new THREE.SphereGeometry(0.38, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2)
    .scale(1, 0.59, 1).translate(x, y + 0.096, z));
  batch.add(gold, new THREE.TorusGeometry(0.467, 0.012, 6, 48, Math.PI * 1.65),
    { pos: [x, y + 0.029, z], rot: [-Math.PI / 2, 0, 0] });
  batch.addRepeated(sharedLampMaterial, new THREE.SphereGeometry(0.035, 10, 7),
    { pos: [x + 0.467, y + 0.047, z] });
}

/**
 * A round skylight sunk into a roof: a soft curb dips to a rose floor with a
 * faint lamp ring, under a lens of opal glass that barely rises above the
 * curb. The lamp ring glows warm at dusk without a light of its own.
 * `centre` is at the level the curb is drawn for; `base` lowers it all.
 */
function addSunkenSkylight(batch: Batch, host: THREE.Group, centre: Point, radius: number, base = 0): void {
  const [x, y, z] = centre;
  const at = (h: number): Point => [x, y + base + h, z];
  // Profile from the outside in, so the top faces up and the inner wall inwards.
  batch.add(moonStone(), new THREE.LatheGeometry([
    new THREE.Vector2(radius + 0.068, 0.034), new THREE.Vector2(radius + 0.05, 0.047),
    new THREE.Vector2(radius + 0.022, 0.05), new THREE.Vector2(radius, 0.042),
    new THREE.Vector2(radius - 0.006, 0.02)
  ], 48), { pos: at(0) });
  batch.add(stationRose(), new THREE.CylinderGeometry(radius, radius, 0.006, 40), { pos: at(0.023) });
  batch.add(sharedLampMaterial, new THREE.TorusGeometry(radius * 0.83, 0.008, 6, 48),
    { pos: at(0.027), rot: [-Math.PI / 2, 0, 0] });
  // The lighter veil of the station glazing: the banded opal variant turns
  // a nearly flat lens solid white, this one lets the rose floor and the
  // lamp ring show through.
  addGlass(host, new THREE.SphereGeometry(radius + 0.004, 40, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    .scale(1, 0.022 / radius, 1).translate(...at(0.03)), false);
}

/** A rounded square in plan, drawn on a shape or a hole. */
function roundedSquare(path: THREE.Path, half: number, radius: number): THREE.Path {
  path.moveTo(-half + radius, -half);
  path.lineTo(half - radius, -half);
  path.quadraticCurveTo(half, -half, half, -half + radius);
  path.lineTo(half, half - radius);
  path.quadraticCurveTo(half, half, half - radius, half);
  path.lineTo(-half + radius, half);
  path.quadraticCurveTo(-half, half, -half, half - radius);
  path.lineTo(-half, -half + radius);
  path.quadraticCurveTo(-half, -half, -half + radius, -half);
  return path;
}

/** Extrudes a plan upwards. Shape x stays x, shape y becomes world z. */
function upward(shape: THREE.Shape, height: number, bevel = 0): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, {
    depth: height, curveSegments: 10, bevelEnabled: bevel > 0,
    bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2
  }).rotateX(Math.PI / 2).translate(0, height + bevel, 0);
}

const TERRACE_HALF = 0.905;   // outer edge of the light plaster rim
const TERRACE_CORNER = 0.12;  // follows the rounded corners of the roof slab
const RIM = 0.052;
const RIM_HEIGHT = 0.082;
const WELL = 0.36;            // radius of the opal skylight

/**
 * The roof of a 2×2 block of apartments: a quiet terrace that joins the four
 * roofs into one building. A light plaster rim runs round the edge and swells
 * on the north side into a curved bench that ends in a small planting bed in
 * the corner. A round skylight of opal glass lies slightly sunk in the deck,
 * held by an open rose-gold line as on the moon house. A thin lamp ring
 * under the glass gives a faint warm glow at dusk without its own light.
 * The rest stays free. (x, z) is the centre of the block in owner space.
 */
function addRoofTerrace(batch: Batch, host: THREE.Group, x: number, y: number, z: number): void {
  const stone = moonStone(), gold = moonBrass();
  const at = (u: number, h: number, v: number): Point => [x + u, y + h, z + v];
  const inner = TERRACE_HALF - RIM;

  // One deck over all four roofs, open where the skylight sinks in.
  const deck = roundedSquare(new THREE.Shape(), TERRACE_HALF - 0.01, TERRACE_CORNER) as THREE.Shape;
  deck.holes.push(new THREE.Path().absarc(0, 0, WELL + 0.04, 0, Math.PI * 2, true));
  batch.add(pastelMaterial(0xf6e4d6), upward(deck, 0.02), { pos: at(0, 0.014, 0) });

  // A low rim with softened edges.
  const bevel = 0.012;
  const rim = roundedSquare(new THREE.Shape(), TERRACE_HALF - bevel, TERRACE_CORNER - bevel) as THREE.Shape;
  rim.holes.push(roundedSquare(new THREE.Path(), inner + bevel, TERRACE_CORNER - RIM + bevel));
  batch.add(stone, upward(rim, RIM_HEIGHT - 2 * bevel, bevel), { pos: at(0, 0.02, 0) });

  // On the north side the rim swells into a curved bench. It reaches into
  // the wall, so the two read as one piece of plaster.
  const edge = -inner - 0.03, from = -0.62, to = inner - 0.3, bulge = 0.2;
  const bench = new THREE.Shape();
  bench.moveTo(from, edge);
  bench.lineTo(to, edge);
  bench.bezierCurveTo(to - 0.06, edge + bulge, from + 0.1, edge + bulge, from, edge);
  batch.add(stone, upward(bench, 0.034, 0.01), { pos: at(0, 0.02, 0) });

  // A small planting bed set into the north-east corner of the rim.
  const corner = inner + 0.012;
  batch.add(stone, new THREE.CylinderGeometry(0.29, 0.29, 0.086, 16, 1, false, Math.PI * 1.5, Math.PI / 2),
    { pos: at(corner, 0.063, -corner) });
  batch.add(pastelMaterial(0x82ab96), new THREE.CylinderGeometry(0.255, 0.255, 0.012, 16, 1, false, Math.PI * 1.5, Math.PI / 2),
    { pos: at(corner + 0.004, 0.108, -corner - 0.004) });
  for (const [angle, distance, radius, colour] of [
    [1.62, 0.17, 0.062, 0x99ccaf], [1.82, 0.08, 0.05, 0x8cbfa4], [1.95, 0.19, 0.04, 0xf6b7c3]
  ] as const) {
    const t = Math.PI * angle;
    batch.addRepeated(pastelMaterial(colour), new THREE.IcosahedronGeometry(radius, 1),
      { pos: at(corner + Math.sin(t) * distance, 0.112 + radius * 0.6, -corner + Math.cos(t) * distance) });
  }

  addSunkenSkylight(batch, host, at(0, 0, 0), WELL);

  // An open rose-gold line round the skylight. The gap faces the bench.
  batch.add(gold, new THREE.TorusGeometry(WELL + 0.105, 0.0065, 5, 56, Math.PI * 1.6),
    { pos: at(0, 0.037, 0), rot: [-Math.PI / 2, 0, Math.PI * 0.7] });
}

const STEP_SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const STEP_RIM = 0.048;
const STEP_RIM_HEIGHT = 0.07;

/**
 * The roof of a moon house that a taller part of the same building looks
 * onto. Instead of a dome on every module the level roof becomes one quiet
 * terrace: a low plaster rim with rounded corners on the open edges, a
 * curved bench against a taller wall, and on one module of the roof a round
 * skylight sunk into the deck with an open rose-gold ring. The rest stays
 * free. Sides run N, E, S, W in grid space;
 * `edges` are the roof extents, `open` the edges without a continuing roof.
 */
export function addStepTerrace(batch: Batch, host: THREE.Group, y: number, edges: number[],
  open: boolean[], bench: number, skylight: boolean): void {
  const stone = moonStone();
  const surface = y + 0.008;   // top of the moon house roof band
  const overhang = 0.018;      // the band overhangs open edges
  const radius = 0.13;         // the band's rounded free corners
  const corner = (i: number) => edges[i] + overhang - radius;
  const free = (a: number, b: number) => open[a] && open[b];

  // Straight rims stop where a rounded corner takes over.
  for (let i = 0; i < 4; i++) {
    if (!open[i]) continue;
    const [dx, dz] = STEP_SIDES[i];
    const [a, b] = dx ? [0, 2] : [3, 1];   // the two ends, in order along the rim
    const from = free(i, a) ? -corner(a) : -edges[a];
    const to = free(i, b) ? corner(b) : edges[b];
    const line = edges[i] + 0.012 - STEP_RIM / 2;
    const length = to - from, middle = (from + to) / 2;
    batch.add(stone, new RoundedBoxGeometry(dx ? STEP_RIM : length, STEP_RIM_HEIGHT, dx ? length : STEP_RIM, 2, 0.016), {
      pos: dx ? [dx * line, surface + STEP_RIM_HEIGHT / 2, middle] : [middle, surface + STEP_RIM_HEIGHT / 2, dz * line]
    });
  }
  const bevel = 0.01;
  for (const [ns, ew] of [[0, 1], [0, 3], [2, 1], [2, 3]]) {
    if (!free(ns, ew)) continue;
    const sx = STEP_SIDES[ew][0], sz = STEP_SIDES[ns][1];
    const outer = edges[ew] + 0.012 - corner(ew) - bevel, inner = outer - STEP_RIM + 2 * bevel;
    const a0 = sx > 0 ? 0 : Math.PI;
    let a1 = sz > 0 ? Math.PI / 2 : Math.PI * 1.5;
    if (a1 - a0 > Math.PI) a1 -= Math.PI * 2;
    const arc = new THREE.Shape();
    arc.absarc(0, 0, outer, a0, a1, a1 < a0);
    arc.absarc(0, 0, inner, a1, a0, a1 > a0);
    arc.closePath();
    batch.add(stone, upward(arc, STEP_RIM_HEIGHT - 2 * bevel, bevel),
      { pos: [sx * corner(ew), surface, sz * corner(ns)] });
  }

  // A curved bench grows from the foot of the taller wall.
  if (bench >= 0) {
    const shape = new THREE.Shape();
    const edge = -0.55, half = 0.31, bulge = 0.18;
    shape.moveTo(-half, edge);
    shape.lineTo(half, edge);
    shape.bezierCurveTo(half - 0.05, edge + bulge, -half + 0.05, edge + bulge, -half, edge);
    batch.add(stone, upward(shape, 0.034, 0.01).rotateY(-bench * Math.PI / 2), { pos: [0, surface, 0] });
  }

  if (!skylight) return;
  addSunkenSkylight(batch, host, [0, y, 0], 0.19, -0.012);
  // Open like the ring on the moon house roof.
  batch.add(moonBrass(), new THREE.TorusGeometry(0.3, 0.008, 5, 48, Math.PI * 1.55),
    { pos: [0, surface + 0.006, 0], rot: [-Math.PI / 2, 0, 0] });
}

/** A shallow barrel vault with glass end caps. Local +X follows the longer
 * side of the roof. Ribs and translucent panes share exactly the same arc. */
function addSkylight(batch: Batch, host: THREE.Group, centre: Point, length: number, width: number, yaw: number): void {
  const gold = moonBrass();
  const rise = width * 0.342;
  const at = (x: number, y: number, z: number): Point => [
    centre[0] + x * Math.cos(yaw) + z * Math.sin(yaw), centre[1] + y,
    centre[2] + z * Math.cos(yaw) - x * Math.sin(yaw)
  ];
  const rot: Point = [0, yaw, 0];
  batch.add(moonStone(), new RoundedBoxGeometry(length + 0.15, 0.069, width + 0.15, 2, 0.032),
    { pos: at(0, -0.035, 0), rot });
  batch.add(pastelMaterial(0x877b9e), new THREE.BoxGeometry(length, 0.012, width), { pos: at(0, 0, 0), rot });
  const shell = new THREE.CylinderGeometry(1, 1, length, 28, 1, true, 0, Math.PI);
  shell.rotateZ(Math.PI / 2).scale(1, rise, width / 2);
  const panes: THREE.BufferGeometry[] = [shell.rotateY(yaw).translate(...centre)];
  const cap = new THREE.Shape();
  cap.absellipse(0, 0, width / 2, rise, 0, Math.PI, false, 0);
  cap.closePath();
  for (const sign of [-1, 1]) {
    panes.push(new THREE.ShapeGeometry(cap, 16)
      .rotateY(yaw + sign * Math.PI / 2).translate(...at(sign * length / 2, 0, 0)));
    batch.add(gold, new THREE.BoxGeometry(length, 0.024, 0.022), { pos: at(0, 0.01, sign * width / 2), rot });
  }
  addGlass(host, mergeGeometries(panes));
  for (const pane of panes) pane.dispose();
  const count = Math.max(3, Math.round(length / 0.345));
  for (let i = 0; i <= count; i++) {
    const x = length * (i / count - 0.5);
    const end = i === 0 || i === count;
    batch.add(end ? gold : moonStone(), new THREE.TorusGeometry(width / 2, end ? 0.022 : 0.013, 6, 24, Math.PI),
      { pos: at(x, 0, 0), rot: [0, yaw + Math.PI / 2, 0], scale: [1, 2 * rise / width, 1] });
  }
  batch.add(gold, new THREE.BoxGeometry(length + 0.04, 0.018, 0.018), { pos: at(0, rise, 0), rot });
  batch.add(sharedLampMaterial, new THREE.BoxGeometry(length * 0.86, 0.012, 0.03), { pos: at(0, 0.027, 0), rot });
}

/** The owner is the north-west tile. Its builder cancels the placed rotation,
 * so a neighbour can be turned or re-coloured without displacing the roof. */
export function addSharedRoof(batch: Batch, host: THREE.Group, roof: Roof, y: number, shop: boolean): void {
  if (!roof.owner) return;
  const cx = (roof.width - 1) / 2, cz = (roof.depth - 1) / 2;
  const alongX = roof.width >= roof.depth;
  const long = Math.max(roof.width, roof.depth), short = Math.min(roof.width, roof.depth);
  const yaw = alongX ? 0 : Math.PI / 2;
  // A square block of four apartments gets one quiet roof terrace.
  if (!shop && roof.width === 2 && roof.depth === 2) {
    addRoofTerrace(batch, host, cx, y, cz);
    return;
  }
  const width = Math.min(shop ? 1.15 : 0.78, short * 0.54);
  if (shop) addSkylight(batch, host, [cx, y + 0.072, cz], Math.min(3.2, long - 0.59), width, yaw);
  else addGardenDome(batch, host, cx, y, cz);
  if (short < 2) return;

  // Leave the perimeter open for terraces and doors on taller neighbours.
  for (const sign of [-1, 1]) {
    const offset = (width / 2 + 0.21) * sign;
    const x = cx + (alongX ? 0 : offset), z = cz + (alongX ? offset : 0);
    const span = Math.min(long - 0.63, 2.4);
    batch.add(moonStone(), new RoundedBoxGeometry(span, 0.092, 0.195, 1, 0.04),
      { pos: [x, y + 0.049, z], rot: [0, yaw, 0] });
    batch.add(pastelMaterial(0x82ab96), new RoundedBoxGeometry(span - 0.048, 0.073, 0.152, 1, 0.036),
      { pos: [x, y + 0.102, z], rot: [0, yaw, 0] });
    for (let i = -1; i <= 1; i++) {
      const step = i * (span / 2 - 0.125);
      const px = x + (alongX ? step : 0), pz = z + (alongX ? 0 : step);
      const tree = !shop && i === sign;
      if (tree) batch.addRepeated(moonBrass(), new THREE.CylinderGeometry(0.014, 0.021, 0.19, 7),
        { pos: [px, y + 0.222, pz] });
      batch.addRepeated(pastelMaterial(i === 0 ? 0x99ccaf : 0xf6b7c3),
        new THREE.IcosahedronGeometry(tree ? 0.154 : 0.08, 1), { pos: [px, y + (tree ? 0.378 : 0.147), pz] });
    }
  }
}

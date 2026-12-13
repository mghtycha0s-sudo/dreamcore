import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { pastelMaterial, sharedLampMaterial, sharedWindowMaterial, type StaticGeometryBatcher } from './buildingBuilders';
import { moonBrass, moonStone, stationGlazing, stationRose } from './stationArchitecture';

type Point = [number, number, number];
type Batch = StaticGeometryBatcher;
type Roof = NonNullable<AdjacencyContext['sharedRoof']>;
const YAW = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];

/** Place a portico in grid coordinates. Full half-fields meet without an
 * end wall. A free end returns to the recessed shop or apartment wall. */
export function addPortico(batch: Batch, edges: number[], side: number, base: number,
  recess: number, kind: 'home' | 'shop' | 'loggia'): void {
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
    { pos: at(0, 0, face - 0.052), rot });
  for (const [extent, sign] of [[left, -1], [right, 1]]) {
    if (extent >= 0.5) continue;
    const w = extent - span;
    batch.add(stone, new THREE.BoxGeometry(w, 0.47, recess - 0.046),
      { pos: at(sign * (extent - w / 2), 0.235, face - (recess + 0.055) / 2), rot });
  }
  const line = (material: THREE.Material, w: number, h: number, d: number, y: number, z: number) =>
    batch.add(material, new THREE.BoxGeometry(w, h, d), { pos: at(0, y, z), rot });
  batch.add(gold, new THREE.BoxGeometry(left + right, 0.012, 0.01),
    { pos: at((right - left) / 2, 0.462, face + 0.003), rot });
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
function addGlass(host: THREE.Group, geometry: THREE.BufferGeometry): void {
  const glass = new THREE.Mesh(geometry, stationGlazing(true));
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

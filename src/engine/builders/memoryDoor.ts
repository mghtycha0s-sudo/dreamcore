import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { memoryRoom } from '../shaders/memoryRoom';
import { pastelMaterial, sharedLampMaterial, StaticGeometryBatcher } from './buildingBuilders';
import { moonPalette } from './moonHouse';
import { moonBrass, moonStone } from './stationArchitecture';

const WIDTH = 0.56, HEIGHT = 1.08, RADIUS = 0.24;
const SILL = 0.104;
const YAW = -0.32;

/** A flat threshold and rounded shoulders. All profiles share a spring line. */
function profile(outer: number, inner?: number): THREE.Shape {
  const shape = new THREE.Shape();
  const outline = (pad: number, reverse: boolean) => {
    const side = reverse ? -1 : 1;
    const x = WIDTH / 2 + pad, y = HEIGHT - RADIUS, r = RADIUS + pad;
    if (reverse) shape.lineTo(-x, 0);
    else shape.moveTo(x, 0);
    shape.lineTo(side * x, y);
    shape.absarc(side * (x - r), y, r, reverse ? Math.PI : 0, Math.PI / 2, reverse);
    shape.lineTo(-side * (x - r), y + r);
    shape.absarc(-side * (x - r), y, r, Math.PI / 2, reverse ? 0 : Math.PI, reverse);
    shape.lineTo(-side * x, 0);
  };
  outline(outer, false);
  if (inner !== undefined) outline(inner, true);
  shape.closePath();
  return shape;
}

function moulding(outer: number, inner: number | undefined, depth: number, bevel = 0) {
  return new THREE.ExtrudeGeometry(profile(outer, inner), {
    depth, curveSegments: 10, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2
  });
}

export function buildMemoryDoor(seed: number): THREE.Group {
  const root = new THREE.Group();
  const casing = new THREE.Group();
  casing.rotation.y = YAW;
  casing.position.z = -0.224;
  root.add(casing);

  const batch = new StaticGeometryBatcher();
  const palette = moonPalette(seed);
  const stone = moonStone(), gold = moonBrass();
  const paint = pastelMaterial(palette.wall), panel = pastelMaterial(palette.roof);
  const trim = pastelMaterial(palette.accent);

  // Two low steps and a narrow brass threshold.
  batch.add(stone, new RoundedBoxGeometry(0.836, 0.054, 0.474, 2, 0.025), { pos: [0, 0.027, 0.09] });
  batch.add(panel, new RoundedBoxGeometry(0.799, 0.053, 0.352, 2, 0.021), { pos: [0, 0.078, 0.042] });
  batch.add(gold, new THREE.BoxGeometry(0.693, 0.01, 0.025), { pos: [0, SILL, 0.14] });

  batch.add(stone, moulding(0.094, 0.009, 0.129, 0.009), { pos: [0, SILL, -0.070] });
  batch.add(paint, moulding(0.080, 0.021, 0.013, 0.005), { pos: [0, SILL, 0.068] });
  batch.add(gold, moulding(0.031, 0.019, 0.011), { pos: [0, SILL, 0.083] });
  batch.add(gold, moulding(0.068, 0.060, 0.009), { pos: [0, SILL, -0.086] });
  for (const sign of [-1, 1]) {
    const x = (WIDTH / 2 + 0.052) * sign;
    batch.add(stone, new RoundedBoxGeometry(0.116, 0.14, 0.181, 2, 0.009), { pos: [x, SILL + 0.066, 0] });
    batch.add(gold, new THREE.BoxGeometry(0.118, 0.012, 0.183), { pos: [x, SILL + 0.123, 0] });
  }
  // A warm pearl is visible from across the island.
  batch.add(gold, new THREE.TorusGeometry(0.052, 0.010, 7, 28), { pos: [0, SILL + HEIGHT + 0.051, 0.106] });
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.044, 18, 12), { pos: [0, SILL + HEIGHT + 0.051, 0.107] });

  // Right-hand hinge leaves the opening clear in the default isometric view.
  // Bake the leaf into the same material batches as the casing.
  const angle = 1.83;
  function leaf(mat: THREE.Material, part: THREE.BufferGeometry, x: number, h: number, z: number) {
    batch.add(mat, part.translate(x - WIDTH / 2, h, z).rotateY(angle)
      .translate(WIDTH / 2, SILL + 0.008, 0.077));
  }
  leaf(paint, moulding(-0.009, undefined, 0.031, 0.005), 0, 0, -0.0155);
  for (const sign of [-1, 1]) {
    // Recessed pastel panels on both sides, with the lock on the free edge.
    const top = moulding(-0.069, undefined, 0.009);
    top.scale(1, 0.52, 1);
    leaf(panel, top, 0, 0.413, sign * 0.024 - 0.0045);
    leaf(panel, new RoundedBoxGeometry(0.407, 0.254, 0.014, 1, 0.007), 0, 0.207, sign * 0.023);
    leaf(trim, new THREE.BoxGeometry(0.30, 0.012, 0.008), 0, 0.374, sign * 0.023);
    leaf(gold, new RoundedBoxGeometry(0.053, 0.136, 0.017, 1, 0.008), -0.216, 0.49, sign * 0.033);
    leaf(gold, new THREE.SphereGeometry(0.035, 14, 10), -0.216, 0.508, sign * 0.065);
  }
  for (const h of [0.17, 0.77]) {
    leaf(gold, new THREE.CylinderGeometry(0.017, 0.017, 0.109, 10), WIDTH / 2, h, 0);
  }
  batch.flushInto(casing);

  // ShapeGeometry already stores local XY in its UVs. Map the aperture to
  // [0,1] and let the plaster overlap its edges by a couple of millimetres.
  const opening = new THREE.ShapeGeometry(profile(0.003), 10);
  const uv = opening.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / WIDTH + 0.5, uv.getY(i) / HEIGHT);
  const view = new THREE.Mesh(opening, memoryRoom());
  view.position.y = SILL;
  view.userData.noAO = true;
  casing.add(view);

  root.userData.bounceColor = paint.color;
  casing.updateMatrix();
  root.userData.nightLightOffset = new THREE.Vector3(0, 0.46, 0.34).applyMatrix4(casing.matrix);
  root.userData.nightLightColor = 0xffae78;
  root.userData.nightLightPriority = 1.5;
  return root;
}

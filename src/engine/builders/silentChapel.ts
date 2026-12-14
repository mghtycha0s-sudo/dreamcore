import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { addSeat } from '../seats';
import { chapelGlass } from '../textures/chapelGlass';
import { dreamFxUniforms, pastelMaterial, sharedLampMaterial, StaticGeometryBatcher } from './buildingBuilders';
import { moonBrass } from './stationArchitecture';

type Point = [number, number, number];
const PI = Math.PI;
const STONE = [
  { name: 'Perlmutt',   wall: 0xf3e2d6, roof: 0xc9a7bc, door: 0x895571 },
  { name: 'Mondflieder', wall: 0xd4c9e8, roof: 0x9489b8, door: 0x594975 },
  { name: 'Aprikose',   wall: 0xf5cbaa, roof: 0xd18d87, door: 0x8c5261 },
  { name: 'Seeopal',    wall: 0xc1ded7, roof: 0x80a8ac, door: 0x42637a },
  { name: 'Rosenquarz', wall: 0xeec4d2, roof: 0xbb819d, door: 0x74435f },
  { name: 'Abendblau',  wall: 0xb5c4db, roof: 0x717da5, door: 0x433e68 }
] as const;

/** Vertical profile in the XY plane, with its threshold at y = 0. */
function arch(width: number, height: number): THREE.Shape {
  const r = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, height - r);
  shape.absarc(0, height - r, r, 0, PI);
  shape.closePath();
  return shape;
}

function stone(shape: THREE.Shape, depth: number, bevel = 0.012): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, {
    depth, curveSegments: 18, bevelSegments: 2, bevelSize: bevel, bevelThickness: bevel
  });
}

export function buildSilentChapel(seed: number): THREE.Group {
  return buildChapel(seed, false);
}

export function buildOpalChapel(seed: number): THREE.Group {
  return buildChapel(seed, true);
}

/** Both designs share a footprint, stone colours, seats and a silent bell. */
function buildChapel(seed: number, opal: boolean): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const panes: THREE.BufferGeometry[] = [];
  const style = STONE[((Math.trunc(seed) % STONE.length) + STONE.length) % STONE.length];
  const wall = pastelMaterial(style.wall);
  const roof = pastelMaterial(style.roof);
  const door = pastelMaterial(style.door);
  const ivory = pastelMaterial(0xffeed9);
  const gold = moonBrass();
  const box = (mat: THREE.Material, size: Point, pos: Point, radius = 0.012) =>
    batch.add(mat, new RoundedBoxGeometry(...size, 1, radius), { pos });
  const ring = (mat: THREE.Material, r: number, tube: number, pos: Point, arc = PI * 2) =>
    batch.add(mat, new THREE.TorusGeometry(r, tube, 6, 48, arc), { pos });
  const rose = (r: number, y: number, z: number, facing: 1 | -1) => {
    const glass = new THREE.CircleGeometry(r, 56);
    const uv = glass.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5);
    if (facing < 0) glass.rotateY(PI);
    panes.push(glass.translate(0, y, z));
    ring(gold, r * 0.66, opal ? 0.005 : 0.009, [0, y, z + facing * 0.012]);
    ring(gold, r * 0.16, opal ? 0.006 : 0.011, [0, y, z + facing * 0.012]);
  };

  // Two steps, then a nave with a soft barrel roof. All four edges stay
  // within the existing 2 × 3 plot, including the entrance on +Z.
  box(ivory, [1.84, 0.1, 2.77], [0, 0.05, -0.04], 0.05);
  box(roof, [1.73, 0.065, 2.61], [0, 0.13, -0.07], 0.03);
  box(ivory, [0.96, 0.06, 0.23], [0, 0.03, 1.37]);
  box(ivory, [0.84, 0.05, 0.19], [0, 0.123, 1.25]);
  box(wall, [1.42, 1.07, 2.14], [0, 0.68, -0.11], 0.07);
  box(ivory, [1.56, 0.08, 2.21], [0, 1.19, -0.11], 0.033);
  batch.add(roof, stone(arch(1.46, 0.75), 2.18), { pos: [0, 1.2, -1.22] });

  // On the opal chapel the ribs continue uninterrupted over the vault.
  for (const z of [-0.69, -0.16, 0.37, 0.9]) {
    ring(ivory, 0.741, 0.022, [0, 1.22, z], PI);
  }
  if (!opal) {
    box(gold, [0.408, 0.066, 1.59], [0, 1.955, 0.105], 0.028);
    const skylight = new THREE.PlaneGeometry(0.35, 1.5);
    const skyUV = skylight.getAttribute('uv');
    for (let i = 0; i < skyUV.count; i++) skyUV.setX(i, 0.75 + skyUV.getX(i) * 0.25);
    panes.push(skylight.rotateX(-PI / 2).translate(0, 1.991, 0.105));
  }

  // A deep, round-headed surround. The glass sits behind the carved opening.
  const front = arch(1.64, 2.15);
  const scale = opal ? 0.8 : 1;
  const eye = new THREE.Path();
  eye.absarc(0, 1.33, 0.578 * scale, 0, 2 * PI, true);
  front.holes.push(eye);
  batch.add(wall, stone(front, 0.162, 0.024), { pos: [0, 0.16, 0.935] });
  batch.add(wall, new THREE.CircleGeometry(0.615 * scale, 48), { pos: [0, 1.49, 0.932], rot: [0, PI, 0] });
  rose(0.59 * scale, 1.49, 1.003, 1);
  ring(ivory, 0.606 * scale, 0.037 * scale, [0, 1.49, 1.126]);
  ring(gold, 0.57 * scale, opal ? 0.009 : 0.015, [0, 1.49, 1.134]);
  ring(gold, 0.665 * scale, opal ? 0.006 : 0.009, [0, 1.49, 1.125]);
  ring(ivory, 0.789, 0.032, [0, 1.49, 1.112], PI);
  for (const side of [-1, 1]) {
    box(ivory, [0.066, 1.33, 0.068], [side * 0.789, 0.825, 1.112], 0.028);
    box(ivory, [0.132, 0.22, 0.16], [side * 0.787, 0.27, 1.077], 0.02);
  }
  batch.add(ivory, stone(arch(0.65, 0.68), 0.074), { pos: [0, 0.16, 1.12] });
  batch.add(gold, stone(arch(0.543, 0.62), 0.015), { pos: [0, 0.16, 1.202] });
  batch.add(door, stone(arch(0.48, 0.59), 0.016), { pos: [0, 0.16, 1.224] });
  box(sharedLampMaterial, [0.014, 0.57, 0.016], [0, 0.45, 1.255]);
  for (const side of [-1, 1]) {
    box(gold, [0.015, 0.11, 0.021], [side * 0.043, 0.395, 1.26]);
    box(gold, [0.067, 0.15, 0.074], [side * 0.518, 0.5, 1.15]);
    batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.052, 12, 8),
      { pos: [side * 0.518, 0.53, 1.205] });
  }

  // The three pairs of lancets sit between shallow buttresses on each side.
  for (const side of [-1, 1]) {
    const yaw = side * PI / 2;
    for (const z of [-0.81, -0.13, 0.55]) {
      batch.add(ivory, stone(arch(0.49, 0.89), 0.062), { pos: [side * 0.69, 0.232, z], rot: [0, yaw, 0] });
      batch.add(gold, stone(arch(0.421, 0.812), 0.012), { pos: [side * 0.759, 0.27, z], rot: [0, yaw, 0] });
      const pane = new THREE.ShapeGeometry(arch(0.39, 0.78), 12);
      const uv = pane.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.625 + uv.getX(i) / 1.56, uv.getY(i) / 0.78);
      panes.push(pane.rotateY(yaw).translate(side * 0.786, 0.284, z));
      box(ivory, [0.12, 0.052, 0.52], [side * 0.76, 0.255, z], 0.015);
    }
    for (const z of [-1.15, -0.47, 0.21, 0.89]) {
      box(wall, [0.14, 1.02, 0.111], [side * 0.749, 0.66, z], 0.034);
      box(ivory, [0.18, 0.073, 0.145], [side * 0.746, 1.089, z]);
    }
  }

  if (opal) {
    // Cut through the tower so the deep stone reveal shades the opal pane.
    const tower = new THREE.Shape();
    tower.moveTo(-0.43, -0.88);
    tower.lineTo(0.43, -0.88);
    tower.lineTo(0.43, 0.88);
    tower.lineTo(-0.43, 0.88);
    tower.closePath();
    const opening = new THREE.Path();
    opening.absarc(0, 0, 0.292, 0, PI * 2, true);
    tower.holes.push(opening);
    batch.add(wall, stone(tower, 0.6, 0.04), { pos: [0, 1.08, -1.335] });
    const glass = new THREE.CircleGeometry(0.293, 48);
    const uv = glass.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, 0.75 + uv.getX(i) * 0.25);
    panes.push(glass.rotateY(PI).translate(0, 1.08, -1.244));
    ring(gold, 0.282, 0.009, [0, 1.08, -1.376]);
  } else {
    box(wall, [0.94, 1.84, 0.68], [0, 1.08, -1.035], 0.079);
    rose(0.368, 1.08, -1.381, -1);
    ring(ivory, 0.381, 0.034, [0, 1.08, -1.39]);
    ring(gold, 0.35, 0.011, [0, 1.08, -1.41]);
  }

  // The narrow open belfry frames the moving bell without a clapper.
  box(ivory, [1.01, 0.093, 0.775], [0, 2.001, -1.035], 0.04);
  const belfry = new THREE.Shape();
  belfry.moveTo(0.407, 0);
  belfry.lineTo(0.407, 0.453);
  belfry.absarc(0, 0.453, 0.407, 0, PI);
  belfry.lineTo(-0.407, 0);
  belfry.lineTo(-0.262, 0);
  belfry.lineTo(-0.262, 0.453);
  belfry.absarc(0, 0.453, 0.262, PI, 0, true);
  belfry.lineTo(0.262, 0);
  belfry.closePath();
  batch.add(wall, stone(belfry, 0.355, 0.019), { pos: [0, 2.042, -1.2125] });
  ring(gold, 0.307, 0.013, [0, 2.495, -0.836], PI);
  ring(roof, 0.404, 0.032, [0, 2.495, -1.035], PI);
  batch.flushInto(root);
  root.add(chapelGlass(panes, dreamFxUniforms.uGlow, opal));

  const bell = new THREE.Group();
  bell.position.set(0, 2.736, -1.035);
  const profile = [[0, 0], [0.025, 0], [0.025, -0.088], [0.083, -0.108],
    [0.114, -0.16], [0.139, -0.302], [0.178, -0.359], [0.178, -0.385],
    [0.149, -0.385], [0.106, -0.302], [0, -0.145]];
  const shell = new THREE.LatheGeometry(profile.reverse().map(([r, y]) => new THREE.Vector2(r, y)), 24);
  bell.add(new THREE.Mesh(shell, gold));
  root.add(bell);
  root.userData.animateRide = (elapsed: number) => {
    bell.rotation.z = Math.sin(elapsed * 0.76) * 0.16;
  };
  for (const z of [-0.48, -0.1, 0.28, 0.66]) {
    for (const x of [-0.28, 0.28]) {
      addSeat(root, { object: root, local: new THREE.Vector3(x, 0.29, z), face: new THREE.Vector3(0, 0, -1), pose: 'sit' });
    }
  }
  root.userData.bounceColor = wall.color;
  root.userData.nightLightOffset = new THREE.Vector3(0, 0.48, 1.36);
  root.userData.nightLightColor = 0xffc4a0;
  root.userData.nightLightPriority = 1;
  return root;
}

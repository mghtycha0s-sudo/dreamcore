import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { crescentLight, pearlShell, starVault } from '../shaders/moonObservatory';
import { pastelMaterial, sharedLampMaterial, sharedWindowMaterial, StaticGeometryBatcher } from './buildingBuilders';
import { moonPalette } from './moonHouse';
import { moonBrass, moonStone, stationRose } from './stationArchitecture';

type Point = [number, number, number];
const TAU = Math.PI * 2;
const RADIUS = 0.72;
const DOME_Y = 0.815;
const DOME_RADIUS = 0.768;
const SQUASH = 0.81;
const CORNICE = { height: 0.731, radius: RADIUS };

/** Recessed port lights and entrance in a continuous cylindrical wall. */
function addDrum(batch: StaticGeometryBatcher, wall: THREE.Material, accent: THREE.Material): void {
  const gold = moonBrass();
  const half = Math.PI * RADIUS / 8;
  for (let i = 0; i < 8; i++) {
    const yaw = i * Math.PI / 4;
    const rot: Point = [0, yaw, 0];
    const at = (y: number, r: number): Point => [Math.sin(yaw) * r, y, Math.cos(yaw) * r];
    const panel = new THREE.Shape();
    panel.moveTo(-half, 0.125);
    if (i === 0) {
      panel.lineTo(-0.15, 0.125);
      panel.lineTo(-0.15, 0.45);
      panel.absarc(0, 0.45, 0.15, Math.PI, 0, true);
      panel.lineTo(0.15, 0.125);
      batch.add(accent, new RoundedBoxGeometry(0.32, 0.5, 0.035, 2, 0.017), { pos: [0, 0.36, 0.638] });
      batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.045, 0.19, 0.012), { pos: [0, 0.39, 0.66] });
    } else if (i % 2 === 0) {
      const hole = new THREE.Path();
      hole.absarc(0, 0.44, 0.166, 0, TAU, true);
      panel.holes.push(hole);
      batch.add(gold, new THREE.TorusGeometry(0.168, 0.012, 6, 40), { pos: at(0.44, 0.716), rot });
      batch.add(stationRose(), new THREE.CircleGeometry(0.167, 36), { pos: at(0.44, 0.644), rot });
      batch.add(crescentLight(), new THREE.SphereGeometry(0.119, 20, 12), {
        pos: at(0.44, 0.644), rot, scale: [1, 1, 0.38]
      });
    } else {
      for (const sign of [-1, 1]) {
        const a = yaw + sign * 0.093;
        batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.055, 0.236, 0.025), {
          pos: [Math.sin(a) * RADIUS, 0.43, Math.cos(a) * RADIUS], rot: [0, a, 0]
        });
      }
    }
    panel.lineTo(half, 0.125);
    panel.lineTo(half, 0.747);
    panel.lineTo(-half, 0.747);
    panel.closePath();
    // Wrap the panel and its reveal around the drum. Local depth becomes radius.
    const shell = new THREE.ExtrudeGeometry(panel, { depth: 0.086, bevelEnabled: false, curveSegments: 18 });
    const pos = shell.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const angle = pos.getX(j) / RADIUS, radius = RADIUS - 0.086 + pos.getZ(j);
      pos.setXYZ(j, Math.sin(angle) * radius, pos.getY(j), Math.cos(angle) * radius);
    }
    shell.computeVertexNormals();
    batch.add(wall, shell, { rot, prismaJoint: CORNICE });
  }
}

function addCrescent(batch: StaticGeometryBatcher): void {
  const moon = new THREE.Shape();
  moon.moveTo(0.135, 0.253);
  moon.bezierCurveTo(-0.27, 0.356, -0.46, -0.182, -0.073, -0.283);
  moon.bezierCurveTo(0.069, -0.321, 0.211, -0.249, 0.26, -0.136);
  moon.bezierCurveTo(-0.068, -0.269, -0.181, 0.135, 0.135, 0.253);
  const rot: Point = [0, -0.72, 0];
  batch.add(crescentLight(), new THREE.ExtrudeGeometry(moon, {
    depth: 0.063, curveSegments: 20, bevelSegments: 3, bevelSize: 0.011, bevelThickness: 0.014
  }), { pos: [0.02, 0, -0.025], rot });
  batch.add(sharedLampMaterial, new THREE.OctahedronGeometry(0.046), {
    pos: [0.115, 0.046, 0.103], rot, scale: [1, 1.8, 1]
  });
}

export function buildCrescentObservatory(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const palette = moonPalette(seed);
  const wall = pastelMaterial(palette.wall);
  const cap = pastelMaterial(palette.roof);
  const accent = pastelMaterial(palette.accent);
  const gold = moonBrass();
  const cream = moonStone();
  const drum = (mat: THREE.Material, r: number, h: number, y: number, prismaJoint?: typeof CORNICE) =>
    batch.add(mat, new THREE.CylinderGeometry(r, r, h, 64), { pos: [0, y, 0], prismaJoint });
  drum(cream, 0.847, 0.066, 0.032);
  drum(cap, 0.783, 0.083, 0.102);
  drum(gold, 0.743, 0.018, 0.143);
  drum(accent, 0.625, 0.601, 0.431);
  addDrum(batch, wall, accent);
  drum(gold, 0.748, 0.021, 0.741, CORNICE);
  drum(cap, 0.801, 0.049, 0.774, CORNICE);
  drum(accent, 0.77, 0.019, 0.805);
  for (let i = 0; i < 3; i++) {
    const h = (i + 1) * 0.05;
    batch.add(cream, new RoundedBoxGeometry(0.55 - i * 0.062, h, 0.118, 2, 0.012),
      { pos: [0, h / 2, 0.937 - 0.105 * i] });
  }
  batch.flushInto(root);

  const dome = new THREE.Group();
  dome.position.y = DOME_Y;
  const moving = new StaticGeometryBatcher();
  // Two real shells, separated by an open meridian. The barrel shares their
  // bearing and always lies in the centre of the gap.
  const cut = 0.29;
  const arc = Math.acos(cut / DOME_RADIUS);
  const r = Math.sqrt(DOME_RADIUS ** 2 - cut ** 2);
  for (const sign of [-1, 1]) {
    const shell = new THREE.SphereGeometry(DOME_RADIUS, 40, 20, Math.PI / 2, Math.PI, 0, arc);
    shell.rotateZ(Math.PI / 2);
    if (sign > 0) shell.rotateY(Math.PI);
    moving.add(pearlShell(), shell, { scale: [1, SQUASH, 1] });
    moving.add(gold, new THREE.TorusGeometry(r, 0.015, 6, 40, Math.PI), {
      pos: [sign * cut, 0, 0], rot: [0, Math.PI / 2, 0], scale: [1, SQUASH, 1]
    });
  }
  moving.add(gold, new THREE.TorusGeometry(DOME_RADIUS, 0.017, 6, 64), { rot: [Math.PI / 2, 0, 0] });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(0.72, 48, 22, 0, TAU, 0, Math.PI / 2), starVault());
  sky.scale.y = 0.715;
  dome.add(sky);
  const barrel = new THREE.Group();
  const scope = new StaticGeometryBatcher();
  const lens = (mat: THREE.Material, width: number, h: number, y: number) =>
    scope.add(mat, new THREE.CylinderGeometry(width, width, h, 28), { pos: [0, y, 0] });
  lens(accent, 0.111, 0.55, 0.704);
  lens(gold, 0.123, 0.042, 0.747);
  lens(cream, 0.139, 0.153, 0.924);
  lens(gold, 0.145, 0.031, 1.01);
  lens(pastelMaterial(0x34295c), 0.12, 0.015, 1.027);
  lens(stationRose(), 0.089, 0.011, 1.036);
  scope.add(sharedLampMaterial, new THREE.SphereGeometry(0.021, 10, 7), { pos: [-0.032, 1.043, -0.035] });
  scope.flushInto(barrel);
  dome.add(barrel);
  moving.flushInto(dome);
  const crescent = new THREE.Group();
  const light = new StaticGeometryBatcher();
  addCrescent(light);
  light.flushInto(crescent);
  root.add(dome, crescent);
  root.userData.nightLightOffset = new THREE.Vector3(0, 0.96, 0.52);
  root.userData.nightLightColor = 0xbfbaff;
  root.userData.nightLightPriority = 1.2;
  root.userData.bounceColor = wall.color;
  const phase = seed % 19;
  const animate = (time: number) => {
    dome.rotation.y = -1.58 + Math.sin(time * 0.12 + phase) * 0.24;
    barrel.rotation.x = 0.96 + 0.088 * Math.sin(time * 0.17 + phase);
    crescent.position.y = 1.93 + 0.031 * Math.sin(time * 0.32 + phase);
  };
  root.userData.animateRide = animate;
  animate(0);
  return root;
}

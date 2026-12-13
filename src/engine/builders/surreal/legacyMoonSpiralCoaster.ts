import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher, orbMaterial, pastelMaterial } from '../buildingBuilders';
import { moonPalette } from '../moonHouse';
import { moonBrass, stationRose } from '../stationArchitecture';
import { CREAM, UP, nacreMaterial } from './builtKit';
import {
  ARCH_FOOT, ARCH_PORCELAIN, SLIM_ARCH, addGateArch, addRibbon, addSlimPost, archFits, ribbonMaterials,
  ribbonUnderside, type RibbonSize, type TrackFrame
} from './coasterRibbon';
import { calmGlow, satin, stoneOf } from './mysticKit';

/*
 * ERSTE FASSUNG der Mondspirale (bis zur Überarbeitung nach Opus-Mondspirale.md).
 * Nicht mehr im Baumenü; nur zum Vergleich und Zurückholen aufbewahrt.
 *
 * Mondspirale (Bauform of `park_coaster`, 4×3): a new coaster in the style of
 * the Moon House. From afar it reads as a large opal moon on a slender
 * porcelain column with a rosé band winding around it. The train climbs one
 * and a half turns around the moon, swoops out wide to the west and glides
 * back into a Moon House station with a rounded canopy and an opal skylight.
 * The spiral hangs on porcelain arms from the moon and its column, so no
 * supports stand inside the turns. Up close: an open rose-gold orbit around
 * the moon and a small pearl floating beside it.
 */

type Point = [number, number, number];

const SPIRAL_CX = 0.15, SPIRAL_CZ = -0.2, SPIRAL_R = 0.95;
const SPIRAL_LOW = 0.5, SPIRAL_HIGH = 1.95;
const MOON_Y = 1.22, MOON_R = 0.42;
const STATION_Z = 1.15, STATION_Y = 0.3;

const RIBBON: RibbonSize = { width: 0.13, height: 0.07, centre: 0, capWidth: 0.11, capHeight: 0.016 };

function rod(batch: StaticGeometryBatcher, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, radius: number): void {
  const delta = b.clone().sub(a);
  const rot = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize()));
  batch.add(mat, new THREE.CylinderGeometry(radius, radius * 1.15, delta.length(), 8), {
    pos: a.clone().lerp(b, 0.5).toArray() as Point, rot: [rot.x, rot.y, rot.z]
  });
}

function roundedRect(halfW: number, halfD: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-halfW + radius, -halfD);
  s.lineTo(halfW - radius, -halfD);
  s.quadraticCurveTo(halfW, -halfD, halfW, -halfD + radius);
  s.lineTo(halfW, halfD - radius);
  s.quadraticCurveTo(halfW, halfD, halfW - radius, halfD);
  s.lineTo(-halfW + radius, halfD);
  s.quadraticCurveTo(-halfW, halfD, -halfW, halfD - radius);
  s.lineTo(-halfW, -halfD + radius);
  s.quadraticCurveTo(-halfW, -halfD, -halfW + radius, -halfD);
  return s;
}

/** A flat rounded slab lying in the ground plane, `thick` high, its bottom at y. */
function slab(halfW: number, halfD: number, radius: number, thick: number): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(roundedRect(halfW, halfD, radius), { depth: thick, bevelEnabled: false, curveSegments: 6 })
    .rotateX(-Math.PI / 2);
}

export function ORIGINAL_buildMoonSpiralCoaster(seed: number, _level = 1, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const palette = moonPalette(seed);
  const wall = pastelMaterial(palette.wall), roof = pastelMaterial(palette.roof), accent = pastelMaterial(palette.accent);
  const cream = pastelMaterial(CREAM), porcelain = satin(ARCH_PORCELAIN), gold = moonBrass();
  const light = calmGlow(0xfff0d6);

  // The circuit: station along the south edge heading east, one and a half
  // turns up around the moon, a wide swoop down the west side and home.
  const points: THREE.Vector3[] = [
    new THREE.Vector3(-1.25, STATION_Y, STATION_Z),
    new THREE.Vector3(-0.45, STATION_Y, STATION_Z),
    new THREE.Vector3(0.3, STATION_Y + 0.01, STATION_Z)
  ];
  const turns = 1.5, spiralSteps = 13;
  const theta0 = THREE.MathUtils.degToRad(40);
  for (let i = 0; i <= spiralSteps; i++) {
    const f = i / spiralSteps;
    const theta = theta0 - f * turns * Math.PI * 2;
    points.push(new THREE.Vector3(
      SPIRAL_CX + SPIRAL_R * Math.cos(theta), SPIRAL_LOW + f * (SPIRAL_HIGH - SPIRAL_LOW), SPIRAL_CZ + SPIRAL_R * Math.sin(theta)
    ));
  }
  points.push(
    new THREE.Vector3(-1.45, 1.35, -1.05),
    new THREE.Vector3(-1.85, 0.72, -0.35),
    new THREE.Vector3(-1.8, 0.42, 0.45),
    new THREE.Vector3(-1.6, 0.32, 0.98)
  );
  const path = new THREE.CatmullRomCurve3(points, true, 'centripetal');
  const length = path.getLength();
  const frame: TrackFrame = (u, point, tangent, right) => {
    path.getPointAt(u, point);
    path.getTangentAt(u, tangent);
    right.crossVectors(UP, tangent).normalize();
  };
  addRibbon(batch, ribbonMaterials(seed), frame, RIBBON, 560, true);

  // The moon on its slender column, with an open orbit and a floating pearl
  const moonBottom = MOON_Y - MOON_R;
  batch.add(stoneOf(ARCH_FOOT), new THREE.CylinderGeometry(0.16, 0.19, 0.06, 20), { pos: [SPIRAL_CX, 0.03, SPIRAL_CZ] });
  batch.add(gold, new THREE.TorusGeometry(0.165, 0.008, 5, 28), { pos: [SPIRAL_CX, 0.062, SPIRAL_CZ], rot: [-Math.PI / 2, 0, 0] });
  batch.add(porcelain, new THREE.CylinderGeometry(0.045, 0.065, moonBottom + 0.05, 14), {
    pos: [SPIRAL_CX, (moonBottom + 0.05) / 2, SPIRAL_CZ]
  });
  batch.add(porcelain, new THREE.CylinderGeometry(0.03, 0.04, SPIRAL_HIGH - MOON_Y - MOON_R + 0.06, 12), {
    pos: [SPIRAL_CX, MOON_Y + MOON_R + (SPIRAL_HIGH - MOON_Y - MOON_R) / 2, SPIRAL_CZ]
  });
  batch.add(nacreMaterial(0xf4cfe0), new THREE.SphereGeometry(MOON_R, 40, 28), { pos: [SPIRAL_CX, MOON_Y, SPIRAL_CZ] });
  batch.add(gold, new THREE.TorusGeometry(MOON_R + 0.08, 0.012, 6, 64, Math.PI * 1.55), {
    pos: [SPIRAL_CX, MOON_Y, SPIRAL_CZ], rot: [-Math.PI / 2 + 0.42, 0.25, 0.6]
  });
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.07, 18, 12), orbMaterial(0xffbb95));
  pearl.position.set(SPIRAL_CX + MOON_R + 0.13, MOON_Y + 0.2, SPIRAL_CZ + 0.12);
  pearl.userData.isFloatingOrb = true;
  pearl.userData.baseY = pearl.position.y;
  pearl.userData.orbPhase = (seed % 628) / 100;
  root.add(pearl);

  // Porcelain arms carry the spiral from the moon and its column
  const p = new THREE.Vector3(), t = new THREE.Vector3();
  const under = ribbonUnderside(RIBBON);
  const centre = new THREE.Vector2(SPIRAL_CX, SPIRAL_CZ);
  const onSpiral = (q: THREE.Vector3) => Math.abs(Math.hypot(q.x - SPIRAL_CX, q.z - SPIRAL_CZ) - SPIRAL_R) < 0.12 && q.y > SPIRAL_LOW - 0.05;
  for (let d = 0.15; d < length; d += 0.42) {
    path.getPointAt(d / length, p);
    if (!onSpiral(p)) continue;
    const toward = new THREE.Vector2(p.x, p.z).sub(centre).normalize();
    const end = new THREE.Vector3(p.x - toward.x * 0.05, p.y + under - 0.005, p.z - toward.y * 0.05);
    const dy = end.y - MOON_Y;
    const reach = Math.abs(dy) < MOON_R - 0.02 ? Math.sqrt(MOON_R * MOON_R - dy * dy) - 0.01 : 0.04;
    const start = new THREE.Vector3(SPIRAL_CX + toward.x * reach, end.y - 0.04, SPIRAL_CZ + toward.y * reach);
    rod(batch, porcelain, start, end, 0.014);
    batch.add(gold, new THREE.SphereGeometry(0.018, 8, 6), { pos: end.toArray() as Point });
  }

  // Outside the spiral: slim posts, gate arches where the track runs high
  for (let d = 0.2; d < length; d += 0.36) {
    path.getPointAt(d / length, p);
    if (onSpiral(p) || p.y < 0.15) continue;
    if (Math.abs(p.z - STATION_Z) < 0.2 && p.x > -1.35 && p.x < 0.4) continue;
    const top = p.y + under - 0.004;
    if (p.y > 0.75 && archFits(top + 0.016)) {
      path.getTangentAt(d / length, t);
      addGateArch(batch, p.x, p.z, 0, top + 0.016, new THREE.Vector3().crossVectors(UP, t));
    } else addSlimPost(batch, p.x, p.z, 0, top);
  }

  // The station: a plaster platform, the track on a low plinth, a rounded
  // canopy in the house colours on porcelain columns and an opal skylight
  const x0 = -1.3, x1 = 0.35, mid = (x0 + x1) / 2, half = (x1 - x0) / 2;
  const platZ = STATION_Z + 0.24, platTop = STATION_Y - 0.01;
  batch.add(wall, slab(half, 0.11, 0.05, platTop), { pos: [mid, 0, platZ] });
  batch.add(cream, slab(half + 0.015, 0.125, 0.06, 0.02), { pos: [mid, platTop, platZ] });
  batch.add(gold, new THREE.BoxGeometry(half * 2, 0.01, 0.008), { pos: [mid, platTop - 0.04, platZ + 0.112] });
  batch.add(wall, slab(half, 0.05, 0.03, STATION_Y + under - 0.002), { pos: [mid, 0, STATION_Z] });
  for (let k = 0; k < 3; k++) {
    const h = platTop * (3 - k) / 3;
    batch.add(cream, new THREE.BoxGeometry(0.1, h, 0.2), { pos: [x1 + 0.07 + k * 0.1, h / 2, platZ] });
  }
  const canopyY = 0.78, canopyZ = STATION_Z + 0.12;
  for (const x of [x0 + 0.08, mid, x1 - 0.08]) {
    for (const z of [STATION_Z - 0.14, platZ + 0.08]) {
      const foot = z > STATION_Z ? platTop : 0;
      batch.add(porcelain, new THREE.CylinderGeometry(0.018, 0.024, canopyY - foot, 10), { pos: [x, (canopyY + foot) / 2, z] });
      batch.add(gold, new THREE.CylinderGeometry(0.026, 0.02, 0.014, 10), { pos: [x, canopyY - 0.007, z] });
    }
  }
  batch.add(roof, slab(half + 0.1, 0.3, 0.14, 0.05), { pos: [mid, canopyY, canopyZ] });
  batch.add(cream, slab(half + 0.12, 0.32, 0.15, 0.018), { pos: [mid, canopyY + 0.05, canopyZ] });
  batch.add(gold, new THREE.TorusGeometry(0.2, 0.008, 5, 36, Math.PI * 1.55), {
    pos: [mid, canopyY + 0.072, canopyZ], rot: [-Math.PI / 2, 0, 0]
  });
  batch.add(stationRose(), new THREE.SphereGeometry(0.15, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), {
    pos: [mid, canopyY + 0.068, canopyZ], scale: [1, 0.5, 1]
  });
  for (const x of [x0 + 0.35, mid, x1 - 0.35]) {
    batch.add(light, new THREE.SphereGeometry(0.026, 10, 8), { pos: [x, canopyY - 0.04, platZ - 0.02] });
  }
  batch.flushInto(root);

  // Small cars in the house colours with a cream rim, the lead car with a nose light
  const tangent = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const axesAt = (u: number) => {
    path.getTangentAt(u, tangent);
    right.crossVectors(UP, tangent).normalize();
    up.crossVectors(tangent, right).normalize();
  };
  const bodyY = RIBBON.centre + RIBBON.height / 2 + 0.026;
  const cars = Array.from({ length: 3 }, (_, i) => {
    const car = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = i === 0 ? accent : wall;
    parts.add(cream, new THREE.BoxGeometry(0.09, 0.03, 0.2), { pos: [0, RIBBON.height / 2 + 0.01, 0] });
    parts.add(paint, slab(0.095, 0.12, 0.045, 0.085), { pos: [0, bodyY, 0] });
    parts.add(cream, slab(0.1, 0.125, 0.05, 0.014), { pos: [0, bodyY + 0.085, 0] });
    parts.add(gold, new THREE.BoxGeometry(0.17, 0.008, 0.008), { pos: [0, bodyY + 0.05, 0.121] });
    if (i === 0) parts.add(light, new THREE.SphereGeometry(0.022, 10, 8), { pos: [0, bodyY + 0.05, 0.14] });
    parts.flushInto(car);
    root.add(car);
    return car;
  });

  root.userData.nightLightOffset = new THREE.Vector3(mid, canopyY - 0.1, platZ);
  root.userData.nightLightColor = 0xffd9a8;

  // Timing: slow up the spiral, a gentle rush down, waiting at the station
  const STEPS = 140;
  const lapTimes = [0];
  const distancePerStep = length / STEPS;
  for (let i = 1; i <= STEPS; i++) {
    const height = path.getPointAt((i - 0.5) / STEPS).y;
    lapTimes.push(lapTimes[i - 1] + distancePerStep / (0.4 + Math.sqrt(Math.max(0, SPIRAL_HIGH - height)) * 0.72));
  }
  const lap = lapTimes[STEPS];
  const carSpacing = 0.27 / length;
  const loadTime = 9;
  const cycle = loadTime + lap;
  const offset = (seed % 100) * 0.13;
  let clock = 0;
  const phase = () => (clock + offset) % cycle;
  const gate = {
    boarding: () => phase() < loadTime - 2.5,
    docked: () => phase() < loadTime,
    lap: () => Math.floor((clock + offset) / cycle)
  };
  // The lead car waits near the east end of the platform
  const startU = 0.09;
  root.userData.animateRide = (elapsed: number) => {
    clock = elapsed;
    const tt = Math.max(0, phase() - loadTime);
    const i = Math.max(1, lapTimes.findIndex(time => time >= tt));
    const lead = (i - 1 + (tt - lapTimes[i - 1]) / (lapTimes[i] - lapTimes[i - 1])) / STEPS;
    cars.forEach((car, index) => {
      const at = (1 + startU + lead - index * carSpacing) % 1;
      path.getPointAt(at, car.position);
      axesAt(at);
      car.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, tangent));
    });
  };
  root.userData.animateRide(0);
  for (const car of cars) {
    addSeat(root, {
      object: car, local: new THREE.Vector3(0, bodyY + 0.05, -0.02), face: new THREE.Vector3(0, 0, 1), pose: 'ride', gate
    });
  }
  return root;
}

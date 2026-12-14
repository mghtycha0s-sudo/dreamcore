import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { addSeat } from '../../seats';
import { markFilmEmitter } from '../../shaders/filmGlow';
import { withMaterialShimmer } from '../../shaders/materialShimmer';
import { dreamFxUniforms, pastelMaterial, sharedWindowMaterial, StaticGeometryBatcher } from '../buildingBuilders';
import { moonBrass } from '../stationArchitecture';
import { annulus, nacreMaterial, type Point } from './builtKit';
import { calmGlow, mysticGlass, satin } from './mysticKit';

const PI = Math.PI;
const TURN = PI * 2;
const styles = [
  { name: 'Perlmutt',   stone: 0xf6e4d7, enamel: 0xc499ae, cabin: 0xf1b8aa },
  { name: 'Seeglas',    stone: 0xc2ded6, enamel: 0x78a9ad, cabin: 0xf2bc9e },
  { name: 'Morgenrot',  stone: 0xf5c1ac, enamel: 0xd17d80, cabin: 0xa2cbc6 },
  { name: 'Mondstein',  stone: 0xd7cdea, enamel: 0x9588bf, cabin: 0xe9a9c2 },
  { name: 'Dämmerblau', stone: 0xb9cbe5, enamel: 0x697fa9, cabin: 0xf3cdab }
] as const;
export const returnWheelColors = styles.map(style => style.name);

let porcelain: THREE.MeshPhysicalMaterial | undefined;
let pearl: THREE.MeshStandardMaterial | undefined;

/** A warm core and a cooler, translucent-looking edge. The light stays on
 * the sphere as the viewing angle changes, including in the menu preview. */
function pearlLight(): THREE.MeshStandardMaterial {
  if (pearl) return pearl;
  pearl = new THREE.MeshStandardMaterial({ color: 0xffede1, roughness: 0.26 });
  pearl.onBeforeCompile = shader => {
    shader.uniforms.uGlow = dreamFxUniforms.uGlow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', `
        vec3 eye = isOrthographic ? vec3(0., 0., 1.) : normalize(vViewPosition);
        float facing = max(dot(normal, eye), 0.);
        vec3 milk = mix(vec3(0.52, 0.45, 0.88), vec3(1., 0.68, 0.45), facing * facing);
        diffuseColor.rgb *= milk;
        totalEmissiveRadiance = milk * (0.26 + 0.52 * uGlow) * (0.42 + 0.58 * facing);
      `);
    markFilmEmitter(shader);
  };
  pearl.customProgramCacheKey = () => 'return-wheel-pearl-v1';
  return pearl;
}

// Each side has its own arcade. The clear slot between them is the path
// of the lowest cabin, which passes just above the boarding platform.
function arcade(width: number, height: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(-width / 2, height);
  shape.lineTo(width / 2, height);
  shape.lineTo(width / 2, 0);
  const bay = width * 0.275;
  const radius = bay * 0.395;
  for (const x of [bay, 0, -bay]) {
    const spring = height - radius - 0.063;
    shape.lineTo(x + radius, 0);
    shape.lineTo(x + radius, spring);
    shape.absarc(x, spring, radius, 0, PI);
    shape.lineTo(x - radius, 0);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 2, curveSegments: 10
  }).translate(0, 0, -depth / 2);
}

/** A pair of swept stone arms carries each rail at its lower quadrant.
 * The control points are relative to the foot and the centre of the roller. */
function arm(width: number, height: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(width * 0.08, height * 0.54, width * 0.84, height * 0.51, width - 0.104, height);
  shape.absarc(width, height, 0.104, PI, 0, true);
  shape.bezierCurveTo(width + 0.1, height * 0.45, width * 0.6, height * 0.3, width * 0.59, 0);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.118, bevelThickness: 0.019, bevelSize: 0.019, bevelSegments: 2, curveSegments: 16
  }).translate(0, 0, -0.059);
}

/** One reusable cabin prototype per paint. The glass is a single open
 * cylinder between the enamel shell and the domed roof. */
function cabin(r: number, paint: THREE.Material): THREE.Group {
  const pod = new THREE.Group();
  const parts = new StaticGeometryBatcher();
  const gold = moonBrass();
  const y = -2 * r;
  parts.add(gold, new THREE.CylinderGeometry(0.015, 0.03, r * 0.94, 8), { pos: [0, -0.47 * r, 0] });
  parts.add(paint, new THREE.SphereGeometry(r, 16, 5, 0, TURN, 0, PI / 2),
    { pos: [0, y + 0.84 * r, 0], scale: [1, 0.34, 1] });
  parts.add(paint, new THREE.SphereGeometry(r, 16, 5, 0, TURN, PI / 2, PI / 2),
    { pos: [0, y, 0], scale: [1, 0.64, 1] });
  parts.add(gold, new THREE.CylinderGeometry(r, r, 0.014, 16, 1, true), { pos: [0, y, 0] });
  parts.add(calmGlow(0xffdfa8), new THREE.CylinderGeometry(r, r, 0.014, 16, 1, true),
    { pos: [0, y + 0.84 * r, 0] });
  for (const sign of [-1, 1]) {
    parts.add(paint, new THREE.BoxGeometry(0.025, r * 0.84, 0.033), { pos: [sign * r * 0.89, y + 0.42 * r, 0] });
  }
  parts.add(mysticGlass(0xc0e5e9), new THREE.CylinderGeometry(0.9 * r, 0.95 * r, 0.84 * r, 16, 1, true),
    { pos: [0, y + 0.42 * r, 0] });
  parts.flushInto(pod);
  return pod;
}

export function buildReturnWheel(seed: number, big: boolean): THREE.Group {
  const root = new THREE.Group();
  const style = styles[((Math.trunc(seed) % styles.length) + styles.length) % styles.length];
  const wall = pastelMaterial(style.stone);
  const enamel = satin(style.enamel);
  const cream = porcelain ??= withMaterialShimmer(nacreMaterial(0xfff4e8), 'ceramic');
  const gold = moonBrass();
  const light = calmGlow(0xffdfa8);
  const radius = big ? 1.67 : 1.085;
  const count = big ? 16 : 10;
  const gap = big ? 0.228 : 0.2;
  const podRadius = big ? 0.173 : 0.148;
  const centerY = radius + (big ? 0.69 : 0.61);
  const step = TURN / count;
  const base = new StaticGeometryBatcher();
  const slab = (mat: THREE.Material, size: Point, pos: Point, bevel = 0.025) =>
    base.add(mat, new RoundedBoxGeometry(...size, 1, bevel), { pos });

  const width = big ? 2.48 : 1.81;
  const deck = big ? 0.62 : 0.54;
  const depth = big ? 0.44 : 0.29;
  const front = gap + depth + 0.105;
  slab(wall, [width + 0.16, 0.094, 2 * front + 0.09], [0, 0.047, 0], 0.046);
  slab(cream, [width + 0.08, 0.04, 2 * front + 0.045], [0, 0.111, 0]);
  const apron = big ? 0.62 : 0.49;
  for (let i = 0; i < 3; i++) {
    const r = apron + 0.068 * i;
    const h = 0.13 - 0.042 * i;
    base.add(cream, new THREE.CylinderGeometry(r, r, h, 24, 1, false, -PI / 2, PI),
      { pos: [0, h / 2, front], scale: [1, 1, 0.58] });
  }

  const rollerX = radius * Math.cos(0.47);
  const rollerY = centerY - radius * Math.sin(0.47);
  const footX = radius * 0.4;
  for (const face of [-1, 1]) {
    const z = face * (front - depth / 2);
    base.add(wall, arcade(width, deck - 0.18, depth), { pos: [0, 0.13, z] });
    slab(enamel, [width + 0.045, 0.025, depth + 0.045], [0, deck - 0.037, z]);
    slab(cream, [width + 0.087, 0.055, depth + 0.085], [0, deck, z]);
    for (const sign of [-1, 1]) {
      const x = sign * rollerX;
      const armZ = face * (gap + 0.182);
      base.add(wall, arm(rollerX - footX, rollerY - deck), {
        pos: [sign * footX, deck, armZ], rot: [0, sign < 0 ? PI : 0, 0]
      });
      base.add(gold, new THREE.CylinderGeometry(0.07, 0.07, 0.14, 16),
        { pos: [x, rollerY, face * (gap + 0.095)], rot: [PI / 2, 0, 0] });
      base.add(enamel, new THREE.CircleGeometry(0.088, 22),
        { pos: [x, rollerY, armZ + face * 0.08], rot: [0, face < 0 ? PI : 0, 0] });
      base.add(gold, new THREE.TorusGeometry(0.082, 0.012, 6, 22),
        { pos: [x, rollerY, armZ + face * 0.085] });
      base.add(light, new THREE.SphereGeometry(0.04, 10, 7), { pos: [x, rollerY, armZ + face * 0.086] });
      slab(sharedWindowMaterial, [0.049, 0.15, 0.024], [sign * width * 0.447, deck * 0.55, face * (front + 0.018)]);
      base.add(light, new THREE.SphereGeometry(0.028, 8, 6),
        { pos: [sign * width * 0.1375, deck - 0.114, face * (front + 0.018)] });
    }
  }
  base.flushInto(root);

  // Only the two pearl rails and their pins turn. There is no central axle.
  const rotor = new THREE.Group();
  rotor.position.y = centerY;
  root.add(rotor);
  const wheel = new StaticGeometryBatcher();
  const band = big ? 0.074 : 0.06;
  for (const sign of [-1, 1]) {
    const z = sign * gap;
    wheel.add(cream, annulus(radius - band, radius + band, 0.058, 48), { pos: [0, 0, z] });
    wheel.add(enamel, annulus(radius - band, radius - band + 0.027, 0.065, 48), { pos: [0, 0, z] });
    wheel.add(gold, new THREE.TorusGeometry(radius + band, 0.012, 6, 96), { pos: [0, 0, z + sign * 0.023] });
    for (let i = 0; i < count; i++) {
      const a = i * step;
      const x = Math.cos(a) * radius, y = Math.sin(a) * radius;
      wheel.add(gold, new THREE.CylinderGeometry(band * 0.64, band * 0.64, 0.018, 12),
        { pos: [x, y, z + sign * 0.035], rot: [PI / 2, 0, 0] });
      wheel.add(light, new THREE.SphereGeometry(band * 0.4, 9, 6), { pos: [x, y, z + sign * 0.045] });
      if (sign > 0) wheel.add(gold, new THREE.CylinderGeometry(0.015, 0.015, gap * 2, 8),
        { pos: [x, y, 0], rot: [PI / 2, 0, 0] });
    }
  }
  wheel.flushInto(rotor);

  // An unconnected pearl with a single satellite travelling on a tilted orbit.
  const orbit = new THREE.Group();
  orbit.rotation.z = -0.34;
  root.add(orbit);
  const jewel = big ? 0.272 : 0.196;
  const halo = new StaticGeometryBatcher();
  halo.add(pearlLight(), new THREE.SphereGeometry(jewel, 32, 24));
  halo.add(gold, new THREE.TorusGeometry(jewel * 2.08, 0.012, 6, 64), { rot: [PI / 2, 0, 0] });
  halo.flushInto(orbit);
  const star = new THREE.Mesh(new THREE.SphereGeometry(jewel * 0.19, 12, 8), light);
  star.userData.batchStatic = true;
  orbit.add(star);

  const cabins = [cabin(podRadius, satin(style.cabin)), cabin(podRadius, enamel)];
  const pods = Array.from({ length: count }, (_, i) => {
    const pod = cabins[i % 2].clone();
    root.add(pod);
    addSeat(root, { object: pod, local: new THREE.Vector3(0, -2.24 * podRadius, 0),
      face: new THREE.Vector3(0, 0, 1), pose: 'pod' });
    return pod;
  });
  root.userData.bounceColor = wall.color;
  root.userData.nightLightOffset = new THREE.Vector3(0, 0.35, front + 0.17);
  root.userData.nightLightColor = 0xc98d72;
  root.userData.nightLightPriority = 1;
  root.userData.animateRide = (elapsed: number) => {
    const angle = elapsed * (big ? 0.075 : 0.096);
    rotor.rotation.z = angle;
    for (let i = 0; i < count; i++) {
      const a = angle + i * step;
      pods[i].position.set(radius * Math.cos(a), centerY + radius * Math.sin(a), 0);
      pods[i].rotation.z = 0.022 * Math.sin(elapsed * 0.72 + i * step);
    }
    orbit.position.y = centerY + 0.03 * Math.sin(elapsed * 0.55);
    star.position.set(jewel * 2.08 * Math.cos(angle * 2), 0, jewel * 2.08 * Math.sin(angle * 2));
  };
  root.userData.animateRide(0);
  return root;
}

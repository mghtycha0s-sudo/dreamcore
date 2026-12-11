import * as THREE from 'three';
import { addSeat } from '../seats';
import { PAVING_HEIGHT, StaticGeometryBatcher, dreamFxUniforms, elsewhereMaterial, pastelMaterial, pavingMaterial, sharedLampMaterial } from './buildingBuilders';
import { poolWaterMaterial } from './liminalBuilders';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { SLIDE_LARGE_POOL, SLIDE_SIDES, slideInlet, type SlidePort } from '../slideNetwork';

type Point = [number, number, number];

const CREAM = 0xffe6bc;
const NAVY = 0x33396b;
const CORAL = 0xe75d50;
const APRICOT = 0xffa43e;
const AQUA = 0x74c9c4;
const PINK = 0xe981b9;
const LILAC = 0xb7a6eb;
const PALETTES = [
  [CORAL, AQUA, APRICOT],
  [PINK, NAVY, AQUA],
  [APRICOT, LILAC, CORAL]
] as const;
const UP = new THREE.Vector3(0, 1, 0);
const lacquerCache = new Map<number, THREE.MeshPhysicalMaterial>();
let tubeGlass: THREE.MeshPhysicalMaterial | undefined;

function lacquer(color: number): THREE.MeshPhysicalMaterial {
  let material = lacquerCache.get(color);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.26, clearcoat: 0.78, clearcoatRoughness: 0.22, side: THREE.DoubleSide
    });
    lacquerCache.set(color, material);
  }
  return material;
}

function box(batch: StaticGeometryBatcher, mat: THREE.Material, size: Point, pos: Point): void {
  batch.add(mat, new THREE.BoxGeometry(...size), { pos });
}

function beam(
  batch: StaticGeometryBatcher, mat: THREE.Material, from: THREE.Vector3, to: THREE.Vector3, radius: number
): void {
  const delta = to.clone().sub(from);
  const rot = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize()));
  batch.add(mat, new THREE.CylinderGeometry(radius, radius, delta.length(), 7), {
    pos: from.clone().lerp(to, 0.5).toArray(), rot: [rot.x, rot.y, rot.z]
  });
}

function cylinder(
  batch: StaticGeometryBatcher, mat: THREE.Material, top: number, bottom: number, h: number, pos: Point
): void {
  batch.add(mat, new THREE.CylinderGeometry(top, bottom, h, 24), { pos });
}

function glow(batch: StaticGeometryBatcher, radius: number, pos: Point): void {
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(radius, 8, 6), { pos });
}

function setMotion(group: THREE.Group, update: (elapsed: number) => void): void {
  group.userData.animateRide = update;
  update(0);
}

function basin(root: THREE.Group, batch: StaticGeometryBatcher, x: number, z: number, w: number, d: number): void {
  batch.add(pastelMaterial(NAVY), new THREE.CylinderGeometry(1, 1, 0.12, 48), {
    pos: [x, 0.067, z], scale: [w, 1, d]
  });
  batch.add(lacquer(CREAM), new THREE.TorusGeometry(1, 0.035, 8, 56).scale(w, d, 1), {
    pos: [x, 0.148, z], rot: [-Math.PI / 2, 0, 0]
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 56).scale(w * 0.975, d * 0.975, 1), poolWaterMaterial(true));
  water.rotation.x = -Math.PI / 2;
  water.position.set(x, 0.134, z);
  water.userData.noAO = true;
  root.add(water);
  root.userData.bubbleEmitter = new THREE.Vector3(x, 0.15, z);
}

function launchDeck(batch: StaticGeometryBatcher, x: number, z: number, height: number, color: number): void {
  const support = pastelMaterial(NAVY), deck = lacquer(color);
  cylinder(batch, support, 0.083, 0.12, height, [x, height / 2, z]);
  cylinder(batch, pastelMaterial(CREAM), 0.22, 0.25, 0.077, [x, height - 0.02, z]);
  cylinder(batch, deck, 0.25, 0.23, 0.076, [x, height + 0.34, z]);
  for (const side of [-1, 1]) {
    box(batch, support, [0.025, 0.36, 0.025], [x + side * 0.17, height + 0.16, z - 0.12]);
    box(batch, support, [0.017, height, 0.019], [x + side * 0.067, height / 2, z - 0.21]);
  }
  for (let y = 0.1; y < height; y += 0.12) box(batch, pastelMaterial(CREAM), [0.14, 0.025, 0.031], [x, y, z - 0.21]);
  glow(batch, 0.041, [x, height + 0.385, z]);
}

let runnelMaterial: THREE.ShaderMaterial | undefined;
function flowingWater(): THREE.ShaderMaterial {
  return runnelMaterial ??= new THREE.ShaderMaterial({
    uniforms: { uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uGlow;
      varying vec2 vUv;
      void main() {
        float streak = pow(0.5 + 0.5 * sin(vUv.y * 71.0 - uTime * 4.2 + sin(vUv.x * 17.0 + uTime) * 0.9), 8.0);
        float wet = sin(vUv.x * 3.14159);
        vec3 blue = mix(vec3(0.94, 0.74, 0.88), vec3(0.29, 0.62, 1.08), uGlow * 0.65);
        gl_FragColor = vec4(blue + streak * 0.27, wet * (0.18 + streak * 0.36));
      }
    `
  });
}

function slideChannel(root: THREE.Group, batch: StaticGeometryBatcher, path: THREE.Curve<THREE.Vector3>, width: number, color: number,
  flowing = true, supports = [0.26, 0.53, 0.79], closed = false
): void {
  const steps = Math.max(16, Math.min(72, Math.ceil(path.getLength() * 17)));
  const across = 8;
  const curve = (radius: number, lift: number, arc: number, cover = false) => {
    const positions: number[] = [], uv: number[] = [], indices: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const center = path.getPointAt(t);
      const tangent = path.getTangentAt(t);
      const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      for (let j = 0; j <= across; j++) {
        const u = j / across, a = (u - 0.5) * 2 * arc;
        const p = center.clone().addScaledVector(side, Math.sin(a) * radius);
        p.y += lift + radius * (cover ? Math.cos(a) * 1.12 : (1 - Math.cos(a)) * 0.85);
        positions.push(...p.toArray());
        uv.push(u, t);
        if (i === 0 || j === 0) continue;
        const upper = (i - 1) * (across + 1) + j;
        const lower = i * (across + 1) + j;
        indices.push(upper - 1, lower - 1, upper, upper, lower - 1, lower);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  };
  batch.add(lacquer(color), curve(width, 0, 1.27), {});
  if (closed) {
    tubeGlass ??= new THREE.MeshPhysicalMaterial({
      color: 0x82c9de, roughness: 0.22, clearcoat: 0.8, opacity: 0.66,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true
    });
    const cover = new THREE.Mesh(curve(width * Math.sin(1.27), width * (1 - Math.cos(1.27)) * 0.85, Math.PI / 2, true), tubeGlass);
    cover.userData.noAO = true;
    root.add(cover);
  }
  if (flowing) {
    const water = new THREE.Mesh(curve(width, 0.009, 0.65), flowingWater());
    water.userData.noAO = true;
    root.add(water);
  }
  for (const side of [-1, 1]) {
    const lip = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps, tangent = path.getTangentAt(t);
      const normal = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      const p = path.getPointAt(t).addScaledVector(normal, side * width * Math.sin(1.27));
      p.y += width * (1 - Math.cos(1.27)) * 0.85;
      return p;
    });
    batch.add(lacquer(color), new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lip), steps, 0.016, 6), {});
  }
  for (const t of supports) {
    const p = path.getPointAt(t);
    if (p.y > 0.25) {
      cylinder(batch, pastelMaterial(NAVY), 0.036, 0.052, p.y - 0.03, [p.x, p.y / 2, p.z]);
      cylinder(batch, pastelMaterial(CREAM), 0.082, 0.07, 0.047, [p.x, p.y - 0.036, p.z]);
    }
  }
}

function portPoint(port: SlidePort, distance = 0.5, height = port.height): THREE.Vector3 {
  const [dx, dz] = SLIDE_SIDES[port.side];
  return new THREE.Vector3(dx * distance, height, dz * distance);
}

function portHandle(port: SlidePort, distance: number, upstream: boolean): THREE.Vector3 {
  return portPoint(port, 0.5 - distance, port.height + (upstream ? 1 : -1) * port.grade * distance);
}

function slidePart(ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  root.rotation.y = (ctx?.rotation ?? 0) * Math.PI / 2;
  const sceneRoot = new THREE.Group();
  sceneRoot.add(root);
  return sceneRoot;
}

export function buildSlideTrack(seed: number, _level: number, ctx?: AdjacencyContext, closed = false): THREE.Group {
  const group = slidePart(ctx);
  const root = group.children[0] as THREE.Group;
  const batch = new StaticGeometryBatcher();
  const route = ctx?.slideRoute;
  const height = route?.height ?? 0.38;
  const entry = route?.entry ?? { side: ((route?.exit?.side ?? (2 + (ctx?.rotation ?? 0)) % 4) + 2) % 4, height: height + 0.08, grade: 0.16 };
  const exit = route?.exit ?? { side: (entry.side + 2) % 4, height: Math.max(0.13, height - 0.08), grade: 0.16 };
  const p1 = portHandle(entry, 0.276, false), p2 = portHandle(exit, 0.276, true);
  p1.y = Math.max(exit.height, p1.y);
  p2.y = Math.min(entry.height, p2.y);
  const path = new THREE.CubicBezierCurve3(
    portPoint(entry, route?.entry ? 0.5 : 0.42), p1, p2, portPoint(exit, route?.exit ? 0.5 : 0.42)
  );
  slideChannel(root, batch, path, 0.128, PALETTES[(route?.seed ?? seed) % PALETTES.length][0], route?.flowing ?? false, [0.5], closed);
  batch.flushInto(root);
  group.userData.slidePath = { object: root, curve: path };
  return group;
}

export function buildSlideTube(seed: number, level: number, ctx?: AdjacencyContext): THREE.Group {
  return buildSlideTrack(seed, level, ctx, true);
}

export function buildSlideTower(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const group = slidePart(ctx);
  const root = group.children[0] as THREE.Group;
  const batch = new StaticGeometryBatcher();
  const route = ctx?.slideRoute;
  const height = route?.height ?? 1.52;
  const [color, counter] = PALETTES[(route?.seed ?? seed) % PALETTES.length];
  const exit = route?.exit ?? { side: (2 + (ctx?.rotation ?? 0)) % 4, height: height - 0.07, grade: 0.16 };
  const face = new THREE.Group();
  face.rotation.y = (2 - exit.side) * Math.PI / 2;
  root.add(face);
  const deck = new StaticGeometryBatcher();
  launchDeck(deck, 0, -0.07, height, counter);
  cylinder(deck, pastelMaterial(NAVY), 0.27, 0.29, 0.085, [0, 0.042, -0.06]);
  deck.flushInto(face);
  const path = new THREE.CubicBezierCurve3(
    portPoint(exit, 0.10, height), portPoint(exit, 0.24, height), portHandle(exit, 0.12, true),
    portPoint(exit, route?.exit ? 0.5 : 0.42)
  );
  slideChannel(root, batch, path, 0.128, color, route?.flowing ?? false, []);
  batch.flushInto(root);
  group.userData.slidePath = { object: root, curve: path };
  return group;
}

export function buildSlidePool(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const group = slidePart(ctx);
  const root = group.children[0] as THREE.Group;
  const batch = new StaticGeometryBatcher();
  const route = ctx?.slideRoute;
  basin(root, batch, 0, 0, 0.425, 0.425);
  group.userData.bubbleEmitter = root.userData.bubbleEmitter;
  if (route?.entry) {
    const path = new THREE.CubicBezierCurve3(
      portPoint(route.entry), portHandle(route.entry, 0.12, false), portPoint(route.entry, 0.20, 0.14),
      portPoint(route.entry, 0.10, 0.14)
    );
    slideChannel(root, batch, path, 0.128, PALETTES[(route.seed ?? seed) % PALETTES.length][0], route.flowing, []);
    group.userData.slidePath = { object: root, curve: path };
  }
  batch.flushInto(root);
  return group;
}

export function buildLargeSlidePool(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const group = slidePart(ctx);
  const root = group.children[0] as THREE.Group;
  const batch = new StaticGeometryBatcher();
  const route = ctx?.slideRoute;
  const inlet = slideInlet({ type: SLIDE_LARGE_POOL, gridX: 0, gridZ: 0, rotation: ctx?.rotation ?? 0 });
  const origin = new THREE.Vector3(inlet.x - 0.5, 0, inlet.z - 0.5);
  const port = route?.entry ?? { side: inlet.side!, height: 0.27, grade: 0.25 };
  basin(root, batch, 0, 0, 0.89, 0.89);
  group.userData.bubbleEmitter = root.userData.bubbleEmitter;
  const [color] = PALETTES[(route?.seed ?? seed) % PALETTES.length];
  const end = portPoint(port, 0.08, 0.14).addScaledVector(origin, 0.72);
  const path = new THREE.CubicBezierCurve3(
    portPoint(port).add(origin), portHandle(port, 0.15, false).add(origin),
    portPoint(port, 0.20, 0.14).addScaledVector(origin, 0.83), end
  );
  slideChannel(root, batch, path, 0.128, color, route?.flowing ?? false, []);
  group.userData.slidePath = { object: root, curve: path };
  for (const [x, z] of [[-0.44, 0.29], [0.26, 0.46], [0.43, -0.22]]) {
    batch.add(lacquer(CREAM), new THREE.SphereGeometry(0.067, 14, 8), { pos: [x, 0.131, z], scale: [1, 1.22, 1] });
  }
  batch.flushInto(root);
  return group;
}

export function buildSpiralSlide(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const [color, counter] = PALETTES[seed % PALETTES.length];
  const points = Array.from({ length: 24 }, (_, i) => {
    const t = i / 23;
    const angle = -Math.PI * 0.20 + Math.PI * 2.72 * t;
    return new THREE.Vector3(Math.cos(angle) * 0.64, 1.9 - t * 1.54, -0.44 + Math.sin(angle) * 0.64);
  });
  points.push(new THREE.Vector3(-0.25, 0.22, 0.45), new THREE.Vector3(-0.15, 0.14, 0.96));
  const first = points[0];
  launchDeck(batch, first.x, first.z - 0.15, first.y, counter);
  basin(root, batch, 0, 0.94, 0.79, 0.46);
  const ride = new THREE.CatmullRomCurve3(points);
  slideChannel(root, batch, ride, 0.146, color);
  root.userData.slidePath = { object: root, curve: ride };
  cylinder(batch, pastelMaterial(counter), 0.10, 0.15, 1.60, [0, 0.80, -0.44]);
  cylinder(batch, lacquer(counter), 0.22, 0.15, 0.059, [0, 1.60, -0.44]);
  glow(batch, 0.068, [0, 1.68, -0.44]);
  batch.flushInto(root);
  return root;
}

export function buildWaveSlides(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const [color, counter, roof] = PALETTES[seed % PALETTES.length];
  basin(root, batch, 0, 0.98, 0.88, 0.44);
  launchDeck(batch, 0, -1.06, 1.46, roof);
  box(batch, pastelMaterial(CREAM), [1.32, 0.083, 0.40], [0, 1.43, -1.03]);
  for (const side of [-1, 1]) {
    const x = side * 0.37;
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 1.49, -1.00), new THREE.Vector3(x + side * 0.18, 1.22, -0.63),
      new THREE.Vector3(x, 0.75, -0.13), new THREE.Vector3(x - side * 0.04, 0.56, 0.18),
      new THREE.Vector3(x + side * 0.06, 0.21, 0.60), new THREE.Vector3(x, 0.14, 0.99)
    ]);
    slideChannel(root, batch, path, 0.15, side < 0 ? color : counter);
    if (side < 0) root.userData.slidePath = { object: root, curve: path };
  }
  batch.add(lacquer(roof), new THREE.TorusGeometry(0.085, 0.022, 8, 18), {
    pos: [0, 0.161, 1.16], rot: [-Math.PI / 2, 0, 0]
  });
  batch.flushInto(root);
  return root;
}

export function buildRollerCoaster(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const [rail, support, carPaint] = PALETTES[seed % PALETTES.length].map(lacquer);
  const station = pastelMaterial(NAVY);
  const summit = 2.26 + (seed % 3) * 0.21;
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.2, 0.35, 0.90),
    new THREE.Vector3(-1.06, 0.37, 0.94),
    new THREE.Vector3(-1.62, 0.58, 0.61),
    new THREE.Vector3(-1.69, 0.95, -0.14),
    new THREE.Vector3(-1.46, 1.53, -0.84),
    new THREE.Vector3(-0.63, summit, -1.02),
    new THREE.Vector3(0.35, 1.37, -1.02),
    new THREE.Vector3(1.04, 0.38, -0.92),
    new THREE.Vector3(1.60, 0.53, -0.55),
    new THREE.Vector3(1.69, 1.16, 0.01),
    new THREE.Vector3(1.45, 0.96, 0.77),
    new THREE.Vector3(0.77, 0.47, 0.94)
  ], true);
  const tangent = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const axesAt = (t: number) => {
    path.getTangentAt(t, tangent);
    right.crossVectors(UP, tangent).normalize();
    up.crossVectors(tangent, right).normalize();
  };
  for (const sign of [-1, 1]) {
    const points = Array.from({ length: 92 }, (_, i) => {
      const t = i / 92;
      axesAt(t);
      return path.getPointAt(t).addScaledVector(right, sign * 0.083);
    });
    const railPath = new THREE.CatmullRomCurve3(points, true);
    batch.add(rail, new THREE.TubeGeometry(railPath, 144, 0.025, 7, true), {});
  }
  const crossbar = new THREE.Matrix4();
  for (let i = 0; i < 80; i++) {
    const t = i / 80, p = path.getPointAt(t);
    axesAt(t);
    const r = new THREE.Euler().setFromRotationMatrix(crossbar.makeBasis(right, up, tangent));
    batch.add(rail, new THREE.BoxGeometry(0.217, 0.023, 0.035), { pos: p.toArray(), rot: [r.x, r.y, r.z] });
    if (i % 5 !== 0 || p.y < 0.44) continue;
    for (const sign of [-1, 1]) {
      const foot = p.clone().addScaledVector(right, sign * 0.19);
      const top = p.clone().addScaledVector(right, sign * 0.06);
      foot.y = 0.045;
      top.y -= 0.025;
      beam(batch, support, foot, top, 0.029);
      cylinder(batch, station, 0.065, 0.084, 0.066, foot.toArray());
    }
    if (i % 10 === 0) glow(batch, 0.041, [p.x, p.y - 0.115, p.z]);
  }
  box(batch, station, [1.32, 0.24, 0.28], [-0.46, 0.12, 1.18]);
  box(batch, lacquer(CREAM), [1.45, 0.075, 0.37], [-0.46, 0.69, 1.20]);
  for (const x of [-1.10, 0.18]) {
    box(batch, support, [0.053, 0.57, 0.055], [x, 0.39, 1.22]);
    glow(batch, 0.051, [x, 0.76, 1.22]);
  }
  batch.flushInto(root);

  const cars = Array.from({ length: 3 }, (_, i) => {
    const car = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    box(parts, i === 0 ? carPaint : rail, [0.21, 0.105, 0.25], [0, 0.065, 0]);
    box(parts, station, [0.145, 0.038, 0.14], [0, 0.126, 0.025]);
    box(parts, carPaint, [0.175, 0.082, 0.034], [0, 0.154, -0.04]);
    glow(parts, 0.024, [0, 0.105, 0.132]);
    parts.flushInto(car);
    root.add(car);
    return car;
  });
  const lapTimes = [0];
  const distancePerStep = path.getLength() / 120;
  for (let i = 1; i <= 120; i++) {
    const height = path.getPointAt((i - 0.5) / 120).y;
    lapTimes.push(lapTimes[i - 1] + distancePerStep / (0.50 + Math.sqrt(Math.max(0, summit - height)) * 0.89));
  }
  const lap = lapTimes[120];
  const carSpacing = 0.295 / path.getLength();
  // The train waits at the platform for riders, then does one lap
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
  setMotion(root, elapsed => {
    clock = elapsed;
    const t = Math.max(0, phase() - loadTime);
    const i = Math.max(1, lapTimes.findIndex(time => time >= t));
    const lead = (i - 1 + (t - lapTimes[i - 1]) / (lapTimes[i] - lapTimes[i - 1])) / 120;
    cars.forEach((car, index) => {
      const offset = (1 + lead - index * carSpacing) % 1;
      path.getPointAt(offset, car.position);
      axesAt(offset);
      car.quaternion.setFromRotationMatrix(crossbar.makeBasis(right, up, tangent));
    });
  });
  for (const car of cars) {
    addSeat(root, { object: car, local: new THREE.Vector3(0, 0.12, 0.02), face: new THREE.Vector3(0, 0, 1), pose: 'ride', gate });
  }
  return root;
}

export function buildFerrisWheel(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const [rimColor, postColor, cabinColor] = PALETTES[seed % PALETTES.length];
  const rim = lacquer(rimColor), post = lacquer(postColor), trim = lacquer(CREAM);
  const radius = 1.15, centerY = 1.57, count = 10;
  box(batch, pastelMaterial(NAVY), [2.26, 0.18, 1.56], [0, 0.09, 0]);
  for (const side of [-1, 1]) {
    for (const span of [-1, 1]) {
      beam(batch, post, new THREE.Vector3(span * 0.73, 0.16, side * 0.42),
        new THREE.Vector3(0, centerY, side * 0.20), 0.065);
    }
    cylinder(batch, trim, 0.15, 0.16, 0.045, [side * 0.75, 0.19, 0.42]);
    glow(batch, 0.058, [side * 0.77, 0.35, 0.67]);
  }
  box(batch, trim, [0.80, 0.068, 0.36], [0, 0.22, 0.47]);
  batch.flushInto(root);

  const rotor = new THREE.Group();
  rotor.position.y = centerY;
  const wheel = new StaticGeometryBatcher();
  for (const z of [-0.12, 0.12]) {
    wheel.add(rim, new THREE.TorusGeometry(radius, 0.041, 8, 72), { pos: [0, 0, z] });
    for (let i = 0; i < count; i++) {
      const angle = i * Math.PI * 2 / count;
      beam(wheel, trim, new THREE.Vector3(0, 0, z),
        new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, z), 0.019);
      const mid = angle + Math.PI / count;
      glow(wheel, 0.033, [Math.cos(mid) * radius, Math.sin(mid) * radius, z * 1.3]);
    }
  }
  wheel.add(lacquer(cabinColor), new THREE.SphereGeometry(0.17, 18, 12), { scale: [1, 1, 1.8] });
  wheel.flushInto(rotor);
  root.add(rotor);

  const pods = Array.from({ length: count }, (_, i) => {
    const pod = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = lacquer([cabinColor, postColor, rimColor][i % 3]);
    parts.add(paint, new THREE.SphereGeometry(0.15, 16, 10), { pos: [0, -0.14, 0], scale: [0.91, 1.08, 0.82] });
    parts.add(lacquer(NAVY), new THREE.SphereGeometry(0.12, 16, 10), { pos: [0, -0.112, 0.057], scale: [0.87, 0.50, 0.72] });
    parts.add(trim, new THREE.TorusGeometry(0.112, 0.011, 6, 20), { pos: [0, -0.11, 0.157], scale: [0.9, 0.60, 1] });
    box(parts, trim, [0.04, 0.091, 0.06], [0, -0.04, 0]);
    parts.flushInto(pod);
    root.add(pod);
    // Every other cabin can carry a Träumer
    if (i % 2 === 0) addSeat(root, { object: pod, local: new THREE.Vector3(0, -0.2, 0.02), face: new THREE.Vector3(0, 0, 1), pose: 'pod' });
    return pod;
  });
  setMotion(root, elapsed => {
    const angle = elapsed * 0.16 + seed % 16;
    rotor.rotation.z = angle;
    pods.forEach((pod, i) => {
      const a = angle + i * 2 * Math.PI / count;
      pod.position.set(Math.cos(a) * radius, centerY + Math.sin(a) * radius, 0.17);
      pod.rotation.z = Math.cos(a) * 0.06;
    });
  });
  return root;
}

export function buildParkCarousel(seed: number): THREE.Group {
  const root = new THREE.Group();
  const base = new StaticGeometryBatcher();
  const moving = new StaticGeometryBatcher();
  const rotor = new THREE.Group();
  const [rimColor, innerColor, seatColor] = PALETTES[seed % PALETTES.length];
  const rim = lacquer(rimColor), trim = lacquer(CREAM), inner = lacquer(innerColor);
  cylinder(base, pastelMaterial(NAVY), 0.90, 0.88, 0.13, [0, 0.07, 0]);
  cylinder(base, rim, 0.87, 0.88, 0.075, [0, 0.15, 0]);
  cylinder(base, inner, 0.12, 0.16, 1.26, [0, 0.77, 0]);
  cylinder(base, rim, 0.82, 0.89, 0.097, [0, 1.39, 0]);
  cylinder(base, inner, 0.24, 0.82, 0.23, [0, 1.54, 0]);
  cylinder(base, trim, 0.165, 0.24, 0.10, [0, 1.69, 0]);
  glow(base, 0.098, [0, 1.82, 0]);
  for (let i = 0; i < 20; i++) {
    const angle = i * Math.PI * 2 / 20;
    glow(base, 0.036, [Math.cos(angle) * 0.84, 1.383, Math.sin(angle) * 0.84]);
  }
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const anchor = new THREE.Vector3(dx * 0.51, 1.32, dz * 0.51);
    const seat = new THREE.Vector3(dx * 0.69, 0.60 + (i % 2) * 0.104, dz * 0.69);
    beam(moving, trim, anchor, seat, 0.012);
    moving.add(lacquer(i % 2 ? seatColor : innerColor), new THREE.SphereGeometry(0.143, 14, 10), {
      pos: seat.toArray(), scale: [1, 0.46, 1]
    });
    moving.add(trim, new THREE.TorusGeometry(0.112, 0.012, 6, 16), {
      pos: seat.clone().add(new THREE.Vector3(0, 0.033, 0)).toArray(), rot: [-Math.PI / 2, 0, 0]
    });
  }
  base.flushInto(root);
  moving.flushInto(rotor);
  root.add(rotor);
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    addSeat(root, {
      object: rotor, local: new THREE.Vector3(dx * 0.69, 0.66 + (i % 2) * 0.104, dz * 0.69),
      face: new THREE.Vector3(dz, 0, -dx), pose: 'ride'
    });
  }
  setMotion(root, elapsed => { rotor.rotation.y = -elapsed * 0.37 - seed % 12; });
  return root;
}

export function buildParkGate(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const [vivid, dark, stripe] = PALETTES[seed % PALETTES.length];
  const trim = lacquer(CREAM);
  box(batch, pavingMaterial(), [2, PAVING_HEIGHT, 1], [0, PAVING_HEIGHT / 2, 0]);
  for (const x of [-0.97, 0.97]) {
    box(batch, pavingMaterial(2), [0.045, 0.028, 1], [x, PAVING_HEIGHT + 0.014, 0]);
  }
  for (const x of [-0.75, 0.75]) {
    cylinder(batch, pastelMaterial(NAVY), 0.225, 0.24, 0.147, [x, 0.074, 0]);
    cylinder(batch, lacquer(vivid), 0.164, 0.205, 0.79, [x, 0.52, 0]);
    for (const y of [0.26, 0.56, 0.83]) cylinder(batch, lacquer(stripe), 0.193, 0.193, 0.044, [x, y, 0]);
    cylinder(batch, lacquer(dark), 0.087, 0.22, 0.22, [x, 0.98, 0]);
    glow(batch, 0.090, [x, 1.17, 0]);
  }
  const arch = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.74, 0.89, 0), new THREE.Vector3(-0.43, 1.18, 0),
    new THREE.Vector3(0, 1.28, 0), new THREE.Vector3(0.43, 1.18, 0), new THREE.Vector3(0.74, 0.89, 0)
  ]);
  batch.add(lacquer(dark), new THREE.TubeGeometry(arch, 40, 0.069, 10), {});
  for (let i = 1; i < 10; i++) {
    const p = arch.getPointAt(i / 10);
    p.z = 0.069;
    glow(batch, 0.033, p.toArray());
  }
  batch.add(trim, new THREE.TorusGeometry(0.17, 0.029, 8, 28), { pos: [0, 1.39, 0.015] });
  const window = new THREE.Mesh(new THREE.CircleGeometry(0.146, 24), elsewhereMaterial(1));
  window.position.set(0, 1.39, 0.016);
  root.add(window);
  batch.flushInto(root);
  return root;
}

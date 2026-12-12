import * as THREE from 'three';
import { surrealMode } from '../surrealFlag';
import { addSeat } from '../seats';
import { PAVING_HEIGHT, StaticGeometryBatcher, dreamFxUniforms, elsewhereMaterial, pastelMaterial, pavingMaterial, sharedLampMaterial } from './buildingBuilders';
import { poolWaterMaterial } from './liminalBuilders';
import { POOL_WATER_Y, addSplash } from './poolBuilders';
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
const ORIGINAL_RIDE_PALETTES = [
  [CORAL, AQUA, APRICOT],
  [PINK, NAVY, AQUA],
  [APRICOT, LILAC, CORAL]
] as const;
// Surreal-Test: peach and rose water slides and park gate on light supports
const SURREAL_RIDE_PALETTES = [
  [0xf7ae98, 0xf3a7bb, 0xffcdab],
  [0xf3a7bb, 0xd98f98, 0xf7b49d],
  [0xffc2a4, 0xeaa3b4, 0xf1a39a]
] as const;
const ORIGINAL_SUPPORT_COLOR = 0x33396b;
const SURREAL_SUPPORT_COLOR = 0xf1dacd;
const ORIGINAL_TUBE_GLASS_COLOR = 0x82c9de;
const SURREAL_TUBE_GLASS_COLOR = 0xf8c3b4;
const ORIGINAL_GATE_BASE_COLOR = 0x33396b;
const SURREAL_GATE_BASE_COLOR = 0xe9cb92;
const palette = (seed: number) =>
  (surrealMode() ? SURREAL_RIDE_PALETTES : ORIGINAL_RIDE_PALETTES)[seed % ORIGINAL_RIDE_PALETTES.length];
/** Posts, pillars and basin walls under the water rides. */
const support = () => pastelMaterial(surrealMode() ? SURREAL_SUPPORT_COLOR : ORIGINAL_SUPPORT_COLOR);
const UP = new THREE.Vector3(0, 1, 0);
const lacquerCache = new Map<number, THREE.MeshPhysicalMaterial>();
const tubeGlasses = new Map<number, THREE.MeshPhysicalMaterial>();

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
  batch.add(support(), new THREE.CylinderGeometry(1, 1, 0.12, 48), {
    pos: [x, 0.067, z], scale: [w, 1, d]
  });
  batch.add(lacquer(CREAM), new THREE.TorusGeometry(1, 0.035, 8, 56).scale(w, d, 1), {
    pos: [x, 0.148, z], rot: [-Math.PI / 2, 0, 0]
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 56).scale(w * 0.975, d * 0.975, 1), poolWaterMaterial(true));
  water.userData.waterSurface = true;
  water.rotation.x = -Math.PI / 2;
  water.position.set(x, 0.134, z);
  water.userData.noAO = true;
  root.add(water);
  root.userData.bubbleEmitter = new THREE.Vector3(x, 0.15, z);
}

function launchDeck(batch: StaticGeometryBatcher, x: number, z: number, height: number, color: number): void {
  const post = support(), deck = lacquer(color);
  cylinder(batch, post, 0.083, 0.12, height, [x, height / 2, z]);
  cylinder(batch, pastelMaterial(CREAM), 0.22, 0.25, 0.077, [x, height - 0.02, z]);
  cylinder(batch, deck, 0.25, 0.23, 0.076, [x, height + 0.34, z]);
  for (const side of [-1, 1]) {
    box(batch, post, [0.025, 0.36, 0.025], [x + side * 0.17, height + 0.16, z - 0.12]);
    box(batch, post, [0.017, height, 0.019], [x + side * 0.067, height / 2, z - 0.21]);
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
    const tint = surrealMode() ? SURREAL_TUBE_GLASS_COLOR : ORIGINAL_TUBE_GLASS_COLOR;
    let tubeGlass = tubeGlasses.get(tint);
    if (!tubeGlass) {
      tubeGlasses.set(tint, tubeGlass = new THREE.MeshPhysicalMaterial({
        color: tint, roughness: 0.22, clearcoat: 0.8, opacity: 0.66,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true
      }));
    }
    const cover = new THREE.Mesh(curve(width * Math.sin(1.27), width * (1 - Math.cos(1.27)) * 0.85, Math.PI / 2, true), tubeGlass);
    cover.userData.noAO = true;
    root.add(cover);
  }
  if (flowing) {
    const water = new THREE.Mesh(curve(width, 0.009, 0.65), flowingWater());
    water.userData.waterSurface = true;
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
      cylinder(batch, support(), 0.036, 0.052, p.y - 0.03, [p.x, p.y / 2, p.z]);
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
  slideChannel(root, batch, path, 0.128, palette(route?.seed ?? seed)[0], route?.flowing ?? false, [0.5], closed);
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
  const [color, counter] = palette(route?.seed ?? seed);
  const exit = route?.exit ?? { side: (2 + (ctx?.rotation ?? 0)) % 4, height: height - 0.07, grade: 0.16 };
  const face = new THREE.Group();
  face.rotation.y = (2 - exit.side) * Math.PI / 2;
  root.add(face);
  const deck = new StaticGeometryBatcher();
  launchDeck(deck, 0, -0.07, height, counter);
  cylinder(deck, support(), 0.27, 0.29, 0.085, [0, 0.042, -0.06]);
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
    slideChannel(root, batch, path, 0.128, palette(route.seed ?? seed)[0], route.flowing, []);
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
  const [color] = palette(route?.seed ?? seed);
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

/** Whether a swimming pool adjoins the local south edge, where a fixed slide runs out. */
function poolAhead(ctx?: AdjacencyContext): boolean {
  return Boolean(ctx?.poolMask && ctx.poolMask & (1 << ((2 + ctx.rotation) % 4)));
}

/** A fixed slide pouring into the pool beyond its south edge: no own basin then. */
function pourIntoPool(root: THREE.Group, x: number): (t: number) => void {
  return addSplash(root, x, 1.82);
}

export function buildSpiralSlide(seed: number, _level = 1, ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const [color, counter] = palette(seed);
  const intoPool = poolAhead(ctx);
  const points = Array.from({ length: 24 }, (_, i) => {
    const t = i / 23;
    const angle = -Math.PI * 0.20 + Math.PI * 2.72 * t;
    return new THREE.Vector3(Math.cos(angle) * 0.64, 1.9 - t * 1.54, -0.44 + Math.sin(angle) * 0.64);
  });
  if (intoPool) {
    points.push(new THREE.Vector3(-0.25, 0.26, 0.6), new THREE.Vector3(-0.18, 0.17, 1.45), new THREE.Vector3(-0.15, POOL_WATER_Y + 0.06, 1.78));
  } else {
    points.push(new THREE.Vector3(-0.25, 0.22, 0.45), new THREE.Vector3(-0.15, 0.14, 0.96));
  }
  const first = points[0];
  launchDeck(batch, first.x, first.z - 0.15, first.y, counter);
  if (!intoPool) basin(root, batch, 0, 0.94, 0.79, 0.46);
  const ride = new THREE.CatmullRomCurve3(points);
  slideChannel(root, batch, ride, 0.146, color);
  root.userData.slidePath = { object: root, curve: ride };
  cylinder(batch, pastelMaterial(counter), 0.10, 0.15, 1.60, [0, 0.80, -0.44]);
  cylinder(batch, lacquer(counter), 0.22, 0.15, 0.059, [0, 1.60, -0.44]);
  glow(batch, 0.068, [0, 1.68, -0.44]);
  batch.flushInto(root);
  if (intoPool) setMotion(root, pourIntoPool(root, -0.15));
  return root;
}

export function buildWaveSlides(seed: number, _level = 1, ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const [color, counter, roof] = palette(seed);
  const intoPool = poolAhead(ctx);
  if (!intoPool) basin(root, batch, 0, 0.98, 0.88, 0.44);
  launchDeck(batch, 0, -1.06, 1.46, roof);
  box(batch, pastelMaterial(CREAM), [1.32, 0.083, 0.40], [0, 1.43, -1.03]);
  const splashes: ((t: number) => void)[] = [];
  for (const side of [-1, 1]) {
    const x = side * 0.37;
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 1.49, -1.00), new THREE.Vector3(x + side * 0.18, 1.22, -0.63),
      new THREE.Vector3(x, 0.75, -0.13), new THREE.Vector3(x - side * 0.04, 0.56, 0.18),
      ...(intoPool
        ? [new THREE.Vector3(x + side * 0.06, 0.28, 0.7), new THREE.Vector3(x, 0.17, 1.45), new THREE.Vector3(x, POOL_WATER_Y + 0.06, 1.78)]
        : [new THREE.Vector3(x + side * 0.06, 0.21, 0.60), new THREE.Vector3(x, 0.14, 0.99)])
    ]);
    slideChannel(root, batch, path, 0.15, side < 0 ? color : counter);
    if (side < 0) root.userData.slidePath = { object: root, curve: path };
    if (intoPool) splashes.push(pourIntoPool(root, x));
  }
  if (!intoPool) {
    batch.add(lacquer(roof), new THREE.TorusGeometry(0.085, 0.022, 8, 18), {
      pos: [0, 0.161, 1.16], rot: [-Math.PI / 2, 0, 0]
    });
  }
  batch.flushInto(root);
  if (intoPool) setMotion(root, t => splashes.forEach(s => s(t)));
  return root;
}

export function buildRollerCoaster(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const [rail, support, carPaint] = ORIGINAL_RIDE_PALETTES[seed % ORIGINAL_RIDE_PALETTES.length].map(lacquer);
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

// Riesenrad: pastel lattice wheel with a ring of lights, gondolas hanging level
// between the two rims, slender A-frames on a pale platform with a boarding deck.
const WHEEL_STYLES = [
  { rim: 0xfbf3e6, accent: 0xf3a7bb, frame: 0xc9b6e4, deck: 0xf2e2d2, edge: 0xe8b7c6 },
  { rim: 0xf6f1fb, accent: 0x9fc6e8, frame: 0xf3b7c8, deck: 0xeee4ee, edge: 0xc9b6e4 },
  { rim: 0xf2f8f3, accent: 0xa9dcc0, frame: 0xf5c9a0, deck: 0xf3e8d6, edge: 0xa9d6c6 }
];
const GONDOLA_COLORS = [0xf3a7bb, 0xa9dcc0, 0xc9b6e4, 0xf2d27a, 0x9fc6e8, 0xf5b38c];

/**
 * Spoke patterns: `classic` is the original (straight spokes plus a zigzag
 * truss), `swirl` gently curved spokes like a flower, `pairs` two spokes per
 * gondola meeting at the rim like a bicycle wheel, `bold` half as many but
 * much thicker spokes with a small inner ring, after the Bogenrad. Only `classic` is used by
 * the game; the others are for the Riesenrad preview page.
 */
export type WheelSpokes = 'classic' | 'swirl' | 'pairs' | 'bold';

function buildWheel(seed: number, big: boolean, spokes: WheelSpokes = 'classic'): THREE.Group {
  const root = new THREE.Group();
  const style = WHEEL_STYLES[seed % WHEEL_STYLES.length];
  const rimMat = lacquer(style.rim), accent = lacquer(style.accent), frame = lacquer(style.frame);
  const radius = big ? 1.72 : 1.12;
  const count = big ? 16 : 10;
  const gap = big ? 0.2 : 0.16;          // half distance between the two rims
  const centerY = radius + (big ? 0.56 : 0.5);
  const halfW = big ? 1.88 : 1.38, halfD = big ? 1.32 : 0.86;
  const deckH = 0.13;

  // Platform: pale deck with a rosy edge, a boarding stage in front, steps down
  const base = new StaticGeometryBatcher();
  const deck = pastelMaterial(style.deck), edge = pastelMaterial(style.edge);
  box(base, edge, [halfW * 2, 0.05, halfD * 2], [0, 0.025, 0]);
  box(base, deck, [halfW * 2 - 0.08, deckH - 0.05, halfD * 2 - 0.08], [0, 0.05 + (deckH - 0.05) / 2, 0]);
  const stageW = big ? 0.9 : 0.66;
  box(base, edge, [stageW + 0.06, 0.03, 0.5], [0, deckH + 0.015, 0.12]);
  for (let k = 0; k < 2; k++) {
    box(base, deck, [stageW * 0.7, deckH * (2 - k) / 3, 0.1], [0, deckH * (2 - k) / 6, halfD - 0.02 + k * 0.1]);
  }
  // Slender A-frames on both sides of the wheel, braced, with a round axle cap
  const legSpread = radius * 0.62;
  for (const side of [-1, 1]) {
    const z = side * (gap + 0.12);
    const footZ = side * (gap + 0.3);
    const hub = new THREE.Vector3(0, centerY, z);
    for (const span of [-1, 1]) {
      const foot = new THREE.Vector3(span * legSpread, deckH, footZ);
      beam(base, frame, foot, hub, big ? 0.05 : 0.04);
      cylinder(base, edge, 0.07, 0.08, 0.04, [foot.x, deckH + 0.02, foot.z]);
    }
    for (const t of [0.34, 0.62]) {
      const y = deckH + (centerY - deckH) * t;
      const x = legSpread * (1 - t);
      const zz = footZ + (z - footZ) * t;
      beam(base, frame, new THREE.Vector3(-x, y, zz), new THREE.Vector3(x, y, zz), 0.018);
    }
  }
  const axle = new THREE.CylinderGeometry(0.05, 0.05, (gap + 0.16) * 2, 14);
  axle.rotateX(Math.PI / 2);
  base.add(frame, axle, { pos: [0, centerY, 0] });
  // Ticket booth with a striped cap and lamps at the stage corners
  const bx = halfW - 0.3, bz = halfD - 0.3;
  cylinder(base, lacquer(style.rim), 0.12, 0.13, 0.26, [bx, deckH + 0.13, bz]);
  box(base, lacquer(0x4a4560), [0.1, 0.07, 0.01], [bx, deckH + 0.17, bz + 0.125]);
  base.add(accent, new THREE.ConeGeometry(0.17, 0.13, 12), { pos: [bx, deckH + 0.33, bz] });
  glow(base, 0.025, [bx, deckH + 0.41, bz]);
  for (const sx of [-1, 1]) {
    const lx = sx * (stageW / 2 + 0.06);
    beam(base, frame, new THREE.Vector3(lx, deckH, halfD - 0.1), new THREE.Vector3(lx, deckH + 0.36, halfD - 0.1), 0.01);
    glow(base, 0.032, [lx, deckH + 0.39, halfD - 0.1]);
  }
  base.flushInto(root);

  // Wheel: two rims tied by a light truss, spokes fanning from the hub to each rim
  const rotor = new THREE.Group();
  rotor.position.y = centerY;
  const wheel = new StaticGeometryBatcher();
  const tube = big ? 0.045 : 0.036;
  const segments = count * 2;
  const at = (i: number, r: number, z: number) => {
    const a = i * Math.PI * 2 / segments;
    return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z);
  };
  for (const z of [-gap, gap]) {
    wheel.add(rimMat, new THREE.TorusGeometry(radius, tube, 8, 96), { pos: [0, 0, z] });
    wheel.add(accent, new THREE.TorusGeometry(radius * 0.86, tube * 0.75, 6, 80), { pos: [0, 0, z] });
    // The bold spokes are tied together by a small ring near the hub
    if (spokes === 'bold') wheel.add(accent, new THREE.TorusGeometry(radius * 0.36, tube * 0.9, 8, 48), { pos: [0, 0, z * 0.78] });
    for (let i = 0; i < segments; i++) {
      // Spokes from the hub out to the rim, and a zigzag between inner ring and rim
      if (spokes === 'classic') {
        if (i % 2 === 0) beam(wheel, rimMat, new THREE.Vector3(0, 0, z * 0.35), at(i, radius, z), 0.011);
        beam(wheel, accent, at(i, radius * 0.86, z), at(i + 1, radius, z), 0.011);
      } else if (i % 2 === 0 && spokes === 'swirl') {
        // A soft curve from the hub, swinging ahead before it meets the rim
        const curve = new THREE.QuadraticBezierCurve3(at(i - 1.1, 0.17, z * 0.4), at(i - 0.15, radius * 0.55, z * 0.8), at(i, radius, z));
        wheel.add(rimMat, new THREE.TubeGeometry(curve, 18, 0.012, 5, false), {});
      } else if (spokes === 'bold') {
        // Few strong spokes, one for every other gondola, like the Bogenrad
        if (i % 4 === 0) beam(wheel, rimMat, at(i, 0.15, z * 0.5), at(i, radius, z), big ? 0.03 : 0.025);
      } else if (i % 2 === 0) {
        // Two spokes from either side of the hub meet at each gondola's rim point
        for (const off of [-0.55, 0.55]) beam(wheel, rimMat, at(i + off, 0.16, z * 0.4), at(i, radius, z), 0.01);
      }
      glow(wheel, big ? 0.034 : 0.028, at(i + 0.5, radius + tube * 0.6, z * 1.08).toArray());
    }
  }
  for (let i = 0; i < segments; i++) {
    // Cross ties between the two rims
    beam(wheel, rimMat, at(i, radius, -gap), at(i, radius, gap), 0.009);
  }
  // Hub: a little flower of lacquer with a light in its heart
  const hubDisc = new THREE.CylinderGeometry(0.15, 0.15, gap * 0.8, 20);
  hubDisc.rotateX(Math.PI / 2);
  wheel.add(accent, hubDisc, {});
  for (const z of [-1, 1]) {
    wheel.add(rimMat, new THREE.TorusGeometry(0.15, 0.03, 8, 24), { pos: [0, 0, z * gap * 0.4] });
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3;
      wheel.add(accent, new THREE.SphereGeometry(0.06, 10, 8), {
        pos: [Math.cos(a) * 0.17, Math.sin(a) * 0.17, z * (gap * 0.4 + 0.02)], scale: [1, 1, 0.5]
      });
    }
    glow(wheel, 0.05, [0, 0, z * (gap * 0.4 + 0.035)]);
  }
  wheel.flushInto(rotor);
  root.add(rotor);

  // Gondolas hang level from a pin between the rims: open sides so riders show
  const cabinR = big ? 0.13 : 0.1;
  const pods = Array.from({ length: count }, (_, i) => {
    const pod = new THREE.Group();
    const parts = new StaticGeometryBatcher();
    const paint = lacquer(GONDOLA_COLORS[(i + seed) % GONDOLA_COLORS.length]);
    const pin = new THREE.CylinderGeometry(0.012, 0.012, gap * 2, 8);
    pin.rotateX(Math.PI / 2);
    parts.add(frame, pin, {});
    box(parts, frame, [0.014, 0.07, 0.014], [0, -0.035, 0]);
    // Roof dome with a tiny light on top
    parts.add(paint, new THREE.SphereGeometry(cabinR * 1.08, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), {
      pos: [0, -0.085, 0], scale: [1, 0.55, 1]
    });
    parts.add(rimMat, new THREE.CylinderGeometry(cabinR * 1.1, cabinR * 1.1, 0.014, 16), { pos: [0, -0.09, 0] });
    glow(parts, 0.014, [0, -0.085 + cabinR * 0.6, 0]);
    // Four slim posts, a waist-high band and the floor
    const cabinH = big ? 0.2 : 0.17;
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2;
      box(parts, rimMat, [0.012, cabinH, 0.012], [Math.cos(a) * cabinR * 0.92, -0.09 - cabinH / 2, Math.sin(a) * cabinR * 0.92]);
    }
    parts.add(paint, new THREE.CylinderGeometry(cabinR, cabinR * 0.92, cabinH * 0.42, 16, 1, true), {
      pos: [0, -0.09 - cabinH + cabinH * 0.21, 0]
    });
    parts.add(paint, new THREE.CylinderGeometry(cabinR * 0.92, cabinR * 0.7, 0.03, 16), { pos: [0, -0.09 - cabinH - 0.012, 0] });
    parts.flushInto(pod);
    root.add(pod);
    if (big || i % 2 === 0) {
      addSeat(root, {
        object: pod, local: new THREE.Vector3(0, -0.09 - cabinH + 0.005, 0),
        face: new THREE.Vector3(0, 0, 1), pose: 'pod'
      });
    }
    return pod;
  });

  const speed = big ? 0.1 : 0.14;
  setMotion(root, elapsed => {
    const angle = elapsed * speed + (seed % 16);
    rotor.rotation.z = angle;
    pods.forEach((pod, i) => {
      const a = angle + i * 2 * Math.PI / count;
      pod.position.set(Math.cos(a) * radius, centerY + Math.sin(a) * radius, 0);
      // A soft swing, as if the wind caught the cabins
      pod.rotation.z = Math.sin(elapsed * 0.9 + i) * 0.04;
    });
  });
  return root;
}

export function buildFerrisWheel(seed: number): THREE.Group {
  return buildWheel(seed, false);
}

export function buildGrandFerrisWheel(seed: number): THREE.Group {
  return buildWheel(seed, true);
}

/** The original wheel with another spoke pattern (preview page only). */
export function buildWheelWithSpokes(seed: number, big: boolean, spokes: WheelSpokes): THREE.Group {
  return buildWheel(seed, big, spokes);
}

// Karussell: striped pastel canopy with a scalloped, lit valance, galloping horses
// on golden poles and an inner ring of crescent-moon seats, all on a turning floor.
const CAROUSEL_STYLES = [
  { a: 0xf3a7bb, b: 0xfbf3e6, column: 0xc9b6e4, deck: 0xf2e2d2, edge: 0xe8b7c6 },
  { a: 0x9fc6e8, b: 0xf6f1fb, column: 0xf3b7c8, deck: 0xeee4ee, edge: 0xc9b6e4 },
  { a: 0xa9dcc0, b: 0xf2f8f3, column: 0xf5c9a0, deck: 0xf3e8d6, edge: 0xa9d6c6 }
];
const HORSE_COLORS = [0xfbf3e6, 0xf3a7bb, 0xc9b6e4, 0x9fc6e8, 0xfbf3e6, 0xa9dcc0, 0xf5c9a0, 0xf6f1fb];
const POLE_GOLD = 0xf2d27a;

/** A small galloping horse facing local +X, saddle on top at y≈0.07. */
export function buildHorse(color: number, accent: THREE.Material, mane: THREE.Material): THREE.Group {
  const horse = new THREE.Group();
  const parts = new StaticGeometryBatcher();
  const coat = lacquer(color);
  parts.add(coat, new THREE.SphereGeometry(0.075, 14, 10), { scale: [1.55, 0.88, 0.72] });
  beam(parts, coat, new THREE.Vector3(0.075, 0.015, 0), new THREE.Vector3(0.125, 0.115, 0), 0.03);
  parts.add(coat, new THREE.SphereGeometry(0.042, 12, 8), { pos: [0.155, 0.125, 0], rot: [0, 0, -0.5], scale: [1.55, 0.8, 0.75] });
  for (const z of [-0.016, 0.016]) {
    parts.add(coat, new THREE.ConeGeometry(0.011, 0.034, 6), { pos: [0.128, 0.17, z], rot: [0, 0, 0.25] });
    // Galloping legs: front pair reaches forward, back pair kicks out
    beam(parts, coat, new THREE.Vector3(0.07, -0.03, z * 1.6), new THREE.Vector3(0.135, -0.085, z * 1.6), 0.013);
    beam(parts, coat, new THREE.Vector3(-0.07, -0.03, z * 1.6), new THREE.Vector3(-0.14, -0.075, z * 1.6), 0.013);
  }
  // Mane along the neck, tail, saddle with a little blanket
  for (let k = 0; k < 4; k++) {
    parts.add(mane, new THREE.SphereGeometry(0.019, 8, 6), { pos: [0.08 + k * 0.016, 0.05 + k * 0.03, 0] });
  }
  beam(parts, mane, new THREE.Vector3(-0.1, 0.02, 0), new THREE.Vector3(-0.16, -0.05, 0), 0.016);
  box(parts, accent, [0.07, 0.012, 0.1], [0.005, 0.058, 0]);
  parts.add(accent, new THREE.SphereGeometry(0.03, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), { pos: [0, 0.062, 0], scale: [1.2, 0.5, 1] });
  parts.flushInto(horse);
  return horse;
}

export function buildParkCarousel(seed: number): THREE.Group {
  const root = new THREE.Group();
  const style = CAROUSEL_STYLES[seed % CAROUSEL_STYLES.length];
  const stripeA = lacquer(style.a), stripeB = lacquer(style.b), column = lacquer(style.column);
  const gold = lacquer(POLE_GOLD);
  const R = 0.9, floorY = 0.14, roofY = 1.36;

  // Static base: rosy plinth with a step ring all around
  const base = new StaticGeometryBatcher();
  cylinder(base, pastelMaterial(style.edge), R + 0.05, R + 0.07, 0.06, [0, 0.03, 0]);
  cylinder(base, pastelMaterial(style.deck), R - 0.01, R, 0.05, [0, 0.085, 0]);
  base.flushInto(root);

  // Everything above turns: floor, column, canopy, horses and moon seats
  const rotor = new THREE.Group();
  const top = new StaticGeometryBatcher();
  cylinder(top, pastelMaterial(style.deck), R - 0.04, R - 0.04, 0.03, [0, floorY - 0.015, 0]);
  top.add(stripeA, new THREE.TorusGeometry(R - 0.045, 0.014, 6, 64), { pos: [0, floorY, 0], rot: [-Math.PI / 2, 0, 0] });
  top.add(stripeA, new THREE.TorusGeometry(0.45, 0.01, 6, 48), { pos: [0, floorY + 0.002, 0], rot: [-Math.PI / 2, 0, 0] });
  // Centre column with cream bands and a ring of lights under the canopy
  cylinder(top, column, 0.12, 0.14, roofY - floorY, [0, (roofY + floorY) / 2, 0]);
  for (const y of [floorY + 0.06, 0.62, roofY - 0.08]) {
    top.add(stripeB, new THREE.TorusGeometry(0.135, 0.022, 8, 24), { pos: [0, y, 0], rot: [-Math.PI / 2, 0, 0] });
  }
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    glow(top, 0.022, [Math.cos(a) * 0.15, roofY - 0.15, Math.sin(a) * 0.15]);
  }
  // Canopy: twelve alternating stripes rising to a crown, a ring under the rim
  const stripes = 12, roofH = 0.5;
  for (let k = 0; k < stripes; k++) {
    top.add(k % 2 ? stripeB : stripeA,
      new THREE.CylinderGeometry(0.07, R + 0.02, roofH, 3, 1, true, k * Math.PI * 2 / stripes, Math.PI * 2 / stripes),
      { pos: [0, roofY + roofH / 2, 0] });
  }
  cylinder(top, column, R + 0.02, R + 0.02, 0.02, [0, roofY + 0.005, 0]);
  top.add(stripeB, new THREE.CylinderGeometry(R + 0.025, R + 0.025, 0.09, 64, 1, true), { pos: [0, roofY - 0.035, 0] });
  top.add(gold, new THREE.TorusGeometry(R + 0.028, 0.012, 6, 64), { pos: [0, roofY + 0.01, 0], rot: [-Math.PI / 2, 0, 0] });
  // Scalloped valance with a light in every scallop
  const scallops = 24;
  for (let k = 0; k < scallops; k++) {
    const a = (k + 0.5) * Math.PI * 2 / scallops;
    const x = Math.cos(a) * (R + 0.025), z = Math.sin(a) * (R + 0.025);
    top.add(k % 2 ? stripeA : column, new THREE.SphereGeometry(0.12, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), {
      pos: [x, roofY - 0.075, z], rot: [0, Math.PI / 2 - a, 0], scale: [1, 0.55, 0.22]
    });
    glow(top, 0.024, [Math.cos(a) * (R + 0.05), roofY - 0.035, Math.sin(a) * (R + 0.05)]);
  }
  // Crown: lacquer ball with a light on a gold spire
  cylinder(top, gold, 0.06, 0.08, 0.05, [0, roofY + roofH + 0.01, 0]);
  top.add(stripeA, new THREE.SphereGeometry(0.075, 14, 10), { pos: [0, roofY + roofH + 0.09, 0] });
  beam(top, gold, new THREE.Vector3(0, roofY + roofH + 0.15, 0), new THREE.Vector3(0, roofY + roofH + 0.26, 0), 0.01);
  glow(top, 0.04, [0, roofY + roofH + 0.29, 0]);

  // Horses on golden poles, bobbing up and down in turn
  const horses: THREE.Group[] = [];
  const ringR = 0.66, horseY = 0.54;
  const mane = lacquer(style.column);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const dx = Math.cos(a), dz = Math.sin(a);
    beam(top, gold, new THREE.Vector3(dx * ringR, floorY, dz * ringR), new THREE.Vector3(dx * ringR, roofY, dz * ringR), 0.011);
    const horse = buildHorse(HORSE_COLORS[(i + seed) % HORSE_COLORS.length], i % 2 ? stripeA : column, mane);
    horse.position.set(dx * ringR, horseY, dz * ringR);
    horse.scale.setScalar(1.3);
    // Nose leads in the direction the floor turns
    horse.rotation.y = Math.atan2(-dx, -dz);
    rotor.add(horse);
    horses.push(horse);
    addSeat(root, { object: horse, local: new THREE.Vector3(0, 0.07, 0), face: new THREE.Vector3(1, 0, 0), pose: 'ride' });
  }
  // Inner ring: four crescent moons to sit in
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * Math.PI / 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const yaw = Math.atan2(-dx, -dz);
    top.add(lacquer(0xf6dc8a), new THREE.TorusGeometry(0.1, 0.04, 10, 20, Math.PI * 1.15), {
      pos: [dx * 0.34, floorY + 0.14, dz * 0.34], rot: [0, yaw, Math.PI * 0.93]
    });
    glow(top, 0.018, [dx * 0.34, floorY + 0.27, dz * 0.34]);
    addSeat(root, {
      object: rotor, local: new THREE.Vector3(dx * 0.34, floorY + 0.06, dz * 0.34),
      face: new THREE.Vector3(-dz, 0, dx), pose: 'ride'
    });
  }
  top.flushInto(rotor);
  root.add(rotor);

  setMotion(root, elapsed => {
    rotor.rotation.y = -elapsed * 0.32 - seed % 12;
    horses.forEach((horse, i) => {
      const t = elapsed * 1.7 + i * Math.PI / 2;
      horse.position.y = horseY + Math.sin(t) * 0.055;
      horse.rotation.z = Math.cos(t) * 0.08;
    });
  });
  return root;
}

export function buildParkGate(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const [vivid, dark, stripe] = palette(seed);
  const trim = lacquer(CREAM);
  box(batch, pavingMaterial(), [2, PAVING_HEIGHT, 1], [0, PAVING_HEIGHT / 2, 0]);
  for (const x of [-0.97, 0.97]) {
    box(batch, pavingMaterial(2), [0.045, 0.028, 1], [x, PAVING_HEIGHT + 0.014, 0]);
  }
  for (const x of [-0.75, 0.75]) {
    cylinder(batch, pastelMaterial(surrealMode() ? SURREAL_GATE_BASE_COLOR : ORIGINAL_GATE_BASE_COLOR), 0.225, 0.24, 0.147, [x, 0.074, 0]);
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

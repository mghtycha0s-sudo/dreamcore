import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { withCloudShadow } from '../shaders/cloudShadow';
import { withMaterialShimmer } from '../shaders/materialShimmer';
import { surrealMode } from '../surrealFlag';
import { getDreamTexture } from '../textures/pixelTextureFactory';
import { dreamFxUniforms, pastelMaterial, sharedLampMaterial, type StaticGeometryBatcher } from './buildingBuilders';

/*
 * Pastel glass station: a barrel vault of mint ironwork with champagne-gold
 * trim, rose scalloped eaves, string lights, ornamental arcades, a rosette in
 * the gable and a little clock tower with an onion dome. The glass tints pale
 * sky and rose by day and glows warm from inside at night (docs 15).
 */

export const STATION_EAVE = 0.59;
export const STATION_HALF_WIDTH = 0.48;
const CROWN = 0.29;
const MOON_CROWN = 0.365;
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const UP = new THREE.Vector3(0, 1, 0);

const glowCache = new Map<number, THREE.MeshStandardMaterial>();
/**
 * Pastel plaster that warms up from within as the night deepens: the ironwork
 * of the station never turns into a dark cage, it keeps its colour in a
 * lantern-lit glow (the emissive part follows uGlow, like the chapel glass).
 */
function lit(color: number): THREE.MeshStandardMaterial {
  let material = glowCache.get(color);
  if (!material) {
    material = withCloudShadow(new THREE.MeshStandardMaterial({
      map: getDreamTexture('pastelStucco'),
      color,
      roughness: 0.86,
      metalness: 0,
      emissive: new THREE.Color(color).multiply(new THREE.Color(0xffc796))
    }));
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer);
      shader.uniforms.uGlow = dreamFxUniforms.uGlow;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance *= smoothstep(0.2, 0.75, uGlow) * 0.4;`);
    };
    const previousKey = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${previousKey()}|station-glow-v1`;
    glowCache.set(color, material);
  }
  return material;
}

export const stationFrame = () => lit(0xb7dccb);
export const stationBrass = () => lit(0xe3c27f);
export const stationStone = () => lit(0xf3e3dd);
export const stationRose = () => lit(0xf1bdcd);
export const stationLilac = () => lit(0xcfbcee);
export const stationCream = () => lit(0xfaf0de);

let roseMetal: THREE.MeshStandardMaterial | undefined;
export function moonBrass(): THREE.MeshStandardMaterial {
  return roseMetal ??= withMaterialShimmer(withCloudShadow(new THREE.MeshStandardMaterial({
    color: 0xe7a181, metalness: 0.26, roughness: 0.32
  })), 'metal');
}

export const moonStone = () => pastelMaterial(0xffe6cf);

const glazingByMode = new Map<boolean, THREE.ShaderMaterial>();
/** Airy pastel veil by day (sky blue to rose); warm amber and rose from within at night. */
export function stationGlazing(moon = surrealMode()): THREE.ShaderMaterial {
  const cached = glazingByMode.get(moon);
  if (cached) return cached;
  const glass = new THREE.ShaderMaterial({
    defines: moon ? { MOON_STATION: 1 } : {},
    uniforms: { uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorld;
      uniform float uTime;
      uniform float uGlow;
      void main() {
        vec3 view = normalize(cameraPosition - vWorld);
        float grazing = clamp(1.0 - abs(dot(normalize(vNormal), view)), 0.0, 1.0);
        float fres = grazing * grazing;
        float sheen = 0.5 + 0.5 * sin(vWorld.x * 2.7 + vWorld.z * 2.1 + vWorld.y * 4.0 + fres * 3.0 - uTime * 0.22);
        float night = smoothstep(0.2, 0.75, uGlow);
        vec3 dayTint = mix(vec3(0.82, 0.93, 0.95), vec3(0.97, 0.84, 0.93), sheen);
        vec3 nightTint = mix(vec3(1.0, 0.80, 0.56), vec3(1.0, 0.68, 0.66), sheen);
        float alpha = mix(0.10 + 0.26 * fres + 0.05 * sheen, 0.20 + 0.28 * fres + 0.08 * sheen, night);
        #ifdef MOON_STATION
          // Use the surface slope so the opal bands continue across both tiles and rotations.
          float slope = abs(normalize(vNormal).y);
          float band = smoothstep(0.92, 1.0, cos(slope * 30.0 + 1.2));
          dayTint = mix(vec3(0.38, 0.78, 0.78), vec3(0.90, 0.75, 0.96), sheen);
          nightTint = mix(vec3(0.42, 0.45, 0.84), vec3(1.0, 0.64, 0.54), sheen);
          alpha = 0.24 + 0.26 * fres + 0.13 * slope + 0.14 * night;
          dayTint += vec3(0.23) * band * slope;
          nightTint += vec3(0.14) * band * slope;
        #endif
        gl_FragColor = vec4(mix(dayTint, nightTint, night), alpha);
      }
    `
  });
  glazingByMode.set(moon, glass);
  return glass;
}

function profile(across: number): number {
  if (surrealMode()) {
    const t = across / STATION_HALF_WIDTH;
    return MOON_CROWN * Math.sqrt(Math.max(0, 1 - t * t));
  }
  return CROWN * Math.cos(across / STATION_HALF_WIDTH * Math.PI / 2);
}

function tube(batch: StaticGeometryBatcher, material: THREE.Material, points: THREE.Vector3[], radius: number, segments = 16): void {
  batch.add(material, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, radius, 5));
}

/** A thin rod between two points. */
function bar(batch: StaticGeometryBatcher, material: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, radius: number): void {
  const direction = new THREE.Vector3().subVectors(b, a);
  const rod = new THREE.CylinderGeometry(radius, radius, direction.length(), 4, 1);
  rod.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize()));
  rod.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  batch.add(material, rod);
}

function bulb(batch: StaticGeometryBatcher, x: number, y: number, z: number, radius = 0.011): void {
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(radius, 6, 4), { pos: [x, y, z] });
}

/** Scalloped fascia board, `length` long along x, hanging down from y = 0. */
export function stationScallops(length: number, count: number, depth: number, thick = 0.01): THREE.BufferGeometry {
  const w = length / count;
  const shoulder = depth * 0.4;
  const shape = new THREE.Shape().moveTo(length / 2, 0).lineTo(-length / 2, 0).lineTo(-length / 2, -shoulder);
  for (let k = 0; k < count; k++) {
    shape.absellipse(-length / 2 + w * (k + 0.5), -shoulder, w / 2, depth - shoulder, Math.PI, Math.PI * 2, false, 0);
  }
  shape.closePath();
  // ExtrudeGeometry has no index; the batcher merges indexed pieces only.
  return mergeVertices(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 6 })
    .translate(0, 0, -thick / 2));
}

/** Broad porcelain ribs, with a second rose-gold rim above the glass. The
 * station owns the seam rib, the concourse supplies its own outer edge. */
function addMoonVault(batch: StaticGeometryBatcher,
  point: (across: number, along: number, lift?: number) => THREE.Vector3, ribs: number[]): void {
  for (const along of ribs) {
    const end = along !== 0;
    const arc = Array.from({ length: 17 }, (_, i) => point(STATION_HALF_WIDTH * (i / 8 - 1), along));
    tube(batch, moonStone(), arc, end ? 0.033 : 0.018, 24);
    if (end) tube(batch, moonBrass(), arc.map(p => p.clone().addScaledVector(UP, 0.033)), 0.008, 24);
  }
  for (const side of [-1, 1]) {
    const edge = side * STATION_HALF_WIDTH;
    bar(batch, moonStone(), point(edge, -0.5), point(edge, 0.5), 0.038);
    bar(batch, moonBrass(), point(edge, -0.5, 0.033), point(edge, 0.5, 0.033), 0.009);
    // Paired fine rails leave the middle of the skylight transparent.
    const rail = side * 0.24;
    bar(batch, moonBrass(), point(rail, -0.5), point(rail, 0.5), 0.009);
  }
}

/** Identical geometry at the seam for the concourse and the platform roof. */
export function stationVault(batch: StaticGeometryBatcher, side: number, ribAt: number[]): THREE.PlaneGeometry {
  const axisX = side % 2 !== 0;
  const point = (across: number, along: number, lift = 0) => {
    const y = STATION_EAVE + profile(across) + lift;
    return axisX ? new THREE.Vector3(along, y, across) : new THREE.Vector3(across, y, along);
  };
  const roof = new THREE.PlaneGeometry(STATION_HALF_WIDTH * 2, 1, 16, 4);
  const points = roof.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const p = point(points.getX(i), points.getY(i));
    points.setXYZ(i, p.x, p.y, p.z);
  }
  roof.computeVertexNormals();

  if (surrealMode()) {
    addMoonVault(batch, point, ribAt);
    return roof;
  }
  const frame = stationFrame(), brass = stationBrass();
  for (const along of ribAt) {
    const centre = along === 0;
    const outer = Array.from({ length: 17 }, (_, i) => point(STATION_HALF_WIDTH * (i / 8 - 1), along));
    tube(batch, centre ? frame : brass, outer, centre ? 0.016 : 0.017, 20);
    // Lacy truss: a second, lower arch with a zigzag between the two
    const inner = Array.from({ length: 17 }, (_, i) => point(STATION_HALF_WIDTH * (i / 8 - 1) * 0.9, along, -0.055));
    tube(batch, frame, inner.slice(1, 16), 0.008, 16);
    for (let i = 0; i < 16; i++) {
      bar(batch, frame, i % 2 === 0 ? outer[i] : inner[i], i % 2 === 0 ? inner[i + 1] : outer[i + 1], 0.0045);
    }
    if (centre) {
      for (const i of [4, 8, 12]) batch.add(brass, new THREE.SphereGeometry(0.013, 8, 6), { pos: outer[i].toArray() });
    }
  }

  // Eave beams, purlins and the golden ridge
  for (const across of [-STATION_HALF_WIDTH, -0.29, 0, 0.29, STATION_HALF_WIDTH]) {
    const eave = Math.abs(across) === STATION_HALF_WIDTH;
    const thickness = eave ? 0.03 : across === 0 ? 0.02 : 0.012;
    batch.add(across === 0 ? brass : frame, new THREE.BoxGeometry(axisX ? 1 : thickness, thickness, axisX ? thickness : 1), {
      pos: point(across, 0).toArray()
    });
  }
  for (const along of [-0.3, 0.3]) batch.add(brass, new THREE.SphereGeometry(0.02, 8, 6), { pos: point(0, along, 0.02).toArray() });

  // Rose scalloped valance along both eaves, with a string of lights in every scallop
  const count = 8, depth = 0.058, top = STATION_EAVE - 0.012;
  for (const sign of [-1, 1]) {
    const out = sign * (STATION_HALF_WIDTH + 0.012);
    batch.add(stationRose(), stationScallops(1, count, depth), {
      pos: axisX ? [0, top, out] : [out, top, 0], rot: [0, axisX ? 0 : Math.PI / 2, 0]
    });
    for (let k = 0; k < count; k++) {
      const along = -0.5 + (k + 0.5) / count;
      bulb(batch, axisX ? along : out + sign * 0.008, top - depth * 0.62, axisX ? out + sign * 0.008 : along);
    }
  }
  return roof;
}

export function stationGable(): THREE.ShapeGeometry {
  const shape = new THREE.Shape().moveTo(-STATION_HALF_WIDTH, 0);
  for (let i = 1; i <= 16; i++) {
    const across = STATION_HALF_WIDTH * (i / 8 - 1);
    shape.lineTo(across, profile(across));
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

/** Rosette, finial and a string of lights on the glazed gable at the open end (direction dx, dz). */
export function addStationGableTrim(batch: StaticGeometryBatcher, dx: number, dz: number): void {
  const yaw = Math.atan2(dx, dz);
  const at = (x: number, y: number, offset = 0) => new THREE.Vector3(x, y, 0.5 + offset).applyAxisAngle(UP, yaw);
  if (surrealMode()) {
    // A rising sun in the blind end of the hall, opposite the entrance.
    for (const r of [0.19, 0.25]) {
      batch.add(moonBrass(), new THREE.TorusGeometry(r, 0.009, 6, 24, Math.PI), {
        pos: at(0, STATION_EAVE, 0.008).toArray(), rot: [0, yaw, 0]
      });
    }
    batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.073, 16, 10), {
      pos: at(0, STATION_EAVE + 0.09).toArray(), rot: [0, yaw, 0], scale: [1, 1, 0.36]
    });
    return;
  }
  const brass = stationBrass(), frame = stationFrame(), rose = stationRose();
  const eye = STATION_EAVE + 0.15;
  const ring = (radius: number, tubeRadius: number, material: THREE.Material) =>
    batch.add(material, new THREE.TorusGeometry(radius, tubeRadius, 5, 28).rotateY(yaw), { pos: at(0, eye).toArray() });
  ring(0.09, 0.009, brass);
  ring(0.052, 0.005, rose);
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    const unit = (r: number) => at(Math.cos(a) * r, eye + Math.sin(a) * r);
    bar(batch, frame, unit(0.02), unit(0.088), 0.0035);
    batch.add(rose, new THREE.SphereGeometry(0.0125, 6, 5), { pos: unit(0.07).toArray() });
  }
  batch.add(brass, new THREE.SphereGeometry(0.022, 8, 6), { pos: at(0, eye).toArray() });
  batch.add(brass, new THREE.ConeGeometry(0.02, 0.07, 6), { pos: at(0, STATION_EAVE + CROWN + 0.04).toArray() });
  for (let i = 2; i <= 14; i += 2) {
    const across = STATION_HALF_WIDTH * (i / 8 - 1);
    const p = at(across, STATION_EAVE + profile(across) - 0.03, 0.013);
    bulb(batch, p.x, p.y, p.z, 0.009);
  }
}

/** Round fluted column on a stepped plinth with a golden capital. */
export function addStationColumn(batch: StaticGeometryBatcher, x: number, z: number): void {
  const stone = stationStone(), rose = stationRose(), brass = stationBrass();
  const top = STATION_EAVE - 0.058;
  batch.add(stone, new THREE.BoxGeometry(0.09, 0.07, 0.09), { pos: [x, 0.035, z] });
  batch.add(rose, new THREE.BoxGeometry(0.062, 0.028, 0.062), { pos: [x, 0.084, z] });
  batch.add(stationFrame(), new THREE.CylinderGeometry(0.0155, 0.0185, top - 0.098, 10), { pos: [x, (top + 0.098) / 2, z] });
  batch.add(brass, new THREE.CylinderGeometry(0.0165, 0.0165, 0.012, 10), { pos: [x, 0.108, z] });
  batch.add(brass, new THREE.CylinderGeometry(0.036, 0.0165, 0.04, 10), { pos: [x, top + 0.012, z] });
  batch.add(stone, new THREE.BoxGeometry(0.07, 0.014, 0.07), { pos: [x, top + 0.039, z] });
}

/** Ornamental round arches and a cream beam between the corner columns, except on the open `skip` sides. */
export function addStationArcade(batch: StaticGeometryBatcher, skip: number): void {
  const cream = stationCream(), brass = stationBrass();
  const spring = 0.455, rise = 0.085;
  SIDES.forEach(([dx, dz], side) => {
    if (skip & (1 << side)) return;
    const [tx, tz] = [-dz, dx];
    const at = (along: number, y: number) => new THREE.Vector3(dx * 0.45 + tx * along, y, dz * 0.45 + tz * along);
    const arch = Array.from({ length: 13 }, (_, i) => {
      const a = i * Math.PI / 12;
      return at(0.45 * Math.cos(a), spring + rise * Math.sin(a));
    });
    tube(batch, cream, arch, 0.0085, 14);
    batch.add(brass, new THREE.SphereGeometry(0.016, 8, 6), { pos: at(0, spring + rise).toArray() });
    for (const along of [-0.2, 0.2]) {
      const p = at(along, spring + rise * Math.sin(Math.acos(along / 0.45)));
      batch.add(brass, new THREE.SphereGeometry(0.009, 6, 5), { pos: [p.x, p.y - 0.014, p.z] });
    }
    batch.add(stationFrame(), new THREE.BoxGeometry(dx ? 0.026 : 0.94, 0.03, dx ? 0.94 : 0.026), {
      pos: [dx * 0.45, STATION_EAVE - 0.03, dz * 0.45]
    });
  });
}

/** A hanging lantern: cord, golden cap, glowing glass and a drop. */
export function addStationLantern(batch: StaticGeometryBatcher, x: number, topY: number, z: number, bodyY: number): void {
  const brass = stationBrass();
  bar(batch, brass, new THREE.Vector3(x, topY, z), new THREE.Vector3(x, bodyY + 0.05, z), 0.0025);
  batch.add(brass, new THREE.CylinderGeometry(0.004, 0.03, 0.03, 8), { pos: [x, bodyY + 0.043, z] });
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.03, 10, 8), { pos: [x, bodyY, z], scale: [1, 1.25, 1] });
  batch.add(brass, new THREE.CylinderGeometry(0.02, 0.004, 0.026, 8), { pos: [x, bodyY - 0.046, z] });
  batch.add(brass, new THREE.SphereGeometry(0.008, 6, 5), { pos: [x, bodyY - 0.066, z] });
}

/** Where the barrel's purlin above (x, z) sits, for hanging things from it. */
export function stationRoofHeight(side: number, x: number, z: number): number {
  return STATION_EAVE + profile(side % 2 !== 0 ? z : x);
}

/** Clear the train through the centre. The tall, flared piers stay in the four corners. */
export function addMoonArcade(batch: StaticGeometryBatcher, halls: number): void {
  const stone = moonStone(), brass = moonBrass();
  for (const x of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) {
    batch.add(stone, new THREE.CylinderGeometry(0.034, 0.048, 0.50, 12), { pos: [x, 0.25, z] });
    batch.add(stationRose(), new THREE.CylinderGeometry(0.051, 0.051, 0.09, 12), { pos: [x, 0.045, z] });
    batch.add(brass, new THREE.CylinderGeometry(0.052, 0.052, 0.014, 12), { pos: [x, 0.095, z] });
    batch.add(stone, new THREE.CylinderGeometry(0.064, 0.033, 0.13, 12), { pos: [x, 0.52, z] });
  }
  SIDES.forEach(([dx, dz], side) => {
    if (halls & (1 << side)) return;
    const arc = Array.from({ length: 17 }, (_, i) => {
      const a = i * Math.PI / 16, s = 0.45 * Math.cos(a);
      return new THREE.Vector3(dx * 0.45 + dz * s, 0.315 + 0.24 * Math.sin(a), dz * 0.45 + dx * s);
    });
    tube(batch, stone, arc, 0.028, 20);
    tube(batch, brass, arc.map(p => p.clone().addScaledVector(UP, -0.028)), 0.007, 20);
  });
}

/** A floating, double-sided clock. The hour beads are the only marks on the face. */
export function addMoonClock(batch: StaticGeometryBatcher, side: number, raised = false): void {
  const ridge = STATION_EAVE + MOON_CROWN;
  const yaw = side % 2 ? Math.PI / 2 : 0;
  const y = ridge + (raised ? 0.59 : 0.414);
  const brass = moonBrass(), stone = moonStone();
  for (const [radius, height, dy, mat] of [
    [0.218, 0.075, 0, stone], [0.196, 0.018, 0.046, brass], [0.164, 0.022, 0.065, stationRose()]
  ] as const) {
    batch.add(mat, new THREE.CylinderGeometry(radius, radius, height, 32), { pos: [0, ridge + dy, 0] });
  }
  const dial = new THREE.CylinderGeometry(0.189, 0.189, 0.046, 40).rotateX(Math.PI / 2);
  batch.add(stationCream(), dial, { pos: [0, y, 0], rot: [0, yaw, 0] });
  for (const [radius, width, material] of [
    [0.19, 0.026, brass], [0.215, 0.014, stone], [0.256, 0.007, brass]
  ] as const) {
    batch.add(material, new THREE.TorusGeometry(radius, width, 8, 48), { pos: [0, y, 0], rot: [0, yaw, 0] });
  }
  const marks = pastelMaterial(0x93576d);
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6;
    const p = new THREE.Vector3(0.137 * Math.sin(a), y + 0.137 * Math.cos(a), 0).applyAxisAngle(UP, yaw);
    const r = k % 3 === 0 ? 0.018 : 0.011;
    batch.add(marks, new THREE.CylinderGeometry(r, r, 0.052, 10).rotateX(Math.PI / 2), {
      pos: p.toArray(), rot: [0, yaw, 0]
    });
  }
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.036, 16, 10), { pos: [0, y + 0.256, 0] });
}

/** A little tower on the ridge: clock on every side, glowing belfry and an onion dome. */
export function addStationClockTower(batch: StaticGeometryBatcher): void {
  const ridge = STATION_EAVE + CROWN;
  const cream = stationCream(), brass = stationBrass(), rose = stationRose();
  const lilac = stationLilac(), mint = stationFrame();
  const dial = cream;
  const box = (mat: THREE.Material, w: number, h: number, d: number, y: number, x = 0, z = 0) =>
    batch.add(mat, new THREE.BoxGeometry(w, h, d), { pos: [x, ridge + y, z] });
  box(rose, 0.30, 0.078, 0.30, -0.02);
  box(brass, 0.325, 0.016, 0.325, 0.026);
  box(cream, 0.235, 0.205, 0.235, 0.13);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(mint, 0.024, 0.2, 0.024, 0.13, sx * 0.1115, sz * 0.1115);
    batch.add(lilac, new THREE.ConeGeometry(0.013, 0.04, 6), { pos: [sx * 0.1115, ridge + 0.27, sz * 0.1115] });
  }
  box(brass, 0.267, 0.016, 0.267, 0.238);
  // Belfry with a warmly glowing arched window on each side
  box(cream, 0.16, 0.09, 0.16, 0.298);
  box(brass, 0.19, 0.012, 0.19, 0.349);
  for (let side = 0; side < 4; side++) {
    const yaw = side * Math.PI / 2;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    batch.add(sharedLampMaterial, new THREE.BoxGeometry(0.044, 0.056, 0.008), {
      pos: [dx * 0.0805, ridge + 0.3, dz * 0.0805], rot: [0, yaw, 0]
    });
    batch.add(sharedLampMaterial, new THREE.CylinderGeometry(0.022, 0.022, 0.008, 10).rotateX(Math.PI / 2), {
      pos: [dx * 0.0805, ridge + 0.328, dz * 0.0805], rot: [0, yaw, 0]
    });
  }
  // Onion dome with a gold band, ball and weathervane
  const onion = [[0.1, 0], [0.114, 0.018], [0.11, 0.042], [0.088, 0.068], [0.056, 0.092], [0.026, 0.116], [0.008, 0.142]];
  batch.add(lilac, new THREE.LatheGeometry(onion.map(([r, y]) => new THREE.Vector2(r, y)), 16), { pos: [0, ridge + 0.355, 0] });
  batch.add(brass, new THREE.CylinderGeometry(0.104, 0.104, 0.008, 16), { pos: [0, ridge + 0.358, 0] });
  batch.add(brass, new THREE.SphereGeometry(0.016, 8, 6), { pos: [0, ridge + 0.508, 0] });
  bar(batch, brass, new THREE.Vector3(0, ridge + 0.5, 0), new THREE.Vector3(0, ridge + 0.585, 0), 0.0035);
  batch.add(rose, new THREE.ConeGeometry(0.012, 0.045, 4), { pos: [0.026, ridge + 0.57, 0], rot: [0, 0, -Math.PI / 2] });
  const dialY = ridge + 0.135;
  for (let side = 0; side < 4; side++) {
    const yaw = side * Math.PI / 2;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    for (const [radius, depth, material] of [[0.091, 0.120, brass], [0.077, 0.127, dial]] as const) {
      batch.add(material, new THREE.CylinderGeometry(radius, radius, 0.008, 24).rotateX(Math.PI / 2), {
        pos: [dx * depth, dialY, dz * depth], rot: [0, yaw, 0]
      });
    }
    // Four rose dots instead of numerals
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      const p = new THREE.Vector3(Math.sin(a) * 0.062, Math.cos(a) * 0.062, 0.133).applyAxisAngle(UP, yaw);
      batch.add(rose, new THREE.SphereGeometry(0.0055, 6, 4), { pos: [p.x, dialY + p.y, p.z] });
    }
  }
}

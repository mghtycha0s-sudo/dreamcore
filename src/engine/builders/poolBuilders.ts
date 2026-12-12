import * as THREE from 'three';
import { surrealMode } from '../surrealFlag';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { SLIDE_SIDES } from '../slideNetwork';
import { StaticGeometryBatcher, dreamFxUniforms, pastelMaterial, sharedLampMaterial } from './buildingBuilders';
import { chromeMaterial, poolTileMaterial } from './liminalBuilders';

// ---------------------------------------------------------------------------
// Schwimmbad: pool tiles drawn like paths that fuse into one raised, tiled
// basin, and a diving tower that turns towards the water.
// ---------------------------------------------------------------------------

type Point = [number, number, number];

/**
 * Sunk pool: the water lies just above the meadow and a flat, wide coping
 * frames it, so the basin reads as set into the ground (see docs 13).
 * Raised basin before: wall 0.2, thickness 0.08, water 0.165, coping 0.13 × 0.035.
 */
export const POOL_WALL_H = 0.022;
const WALL_T = 0.11;
export const POOL_WATER_Y = 0.03;
const COPING_W = 0.15;
const COPING_H = 0.03;
/** Darker waterline tiles along the inside of the coping. */
const WATERLINE = 0x4f9fb8;

/** Coping colours: one per basin, picked from the basin's lowest seed. */
const COPING_COLORS = [0xfff1df, 0xf7cfe0, 0xcfe9dc, 0xdcd3f3] as const;
const RING_COLORS = [0xe75d50, 0xffa43e, 0xe981b9, 0x74c9c4] as const;
/** Diagonal of corner i (NE, SE, SW, NW): it lies between grid sides i and i + 1. */
const CORNERS = [[1, -1], [1, 1], [-1, 1], [-1, -1]] as const;

const lacquerCache = new Map<number, THREE.MeshPhysicalMaterial>();
function lacquer(color: number): THREE.MeshPhysicalMaterial {
  let material = lacquerCache.get(color);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 0.75, clearcoatRoughness: 0.2 });
    lacquerCache.set(color, material);
  }
  return material;
}

function box(batch: StaticGeometryBatcher, mat: THREE.Material, size: Point, pos: Point, uvScale?: number): void {
  batch.add(mat, new THREE.BoxGeometry(...size), { pos, ...(uvScale ? { uvScale } : {}) });
}

let poolWater: THREE.ShaderMaterial | undefined;
/**
 * Pool water in world space, so neighbouring tiles join without a seam: the
 * mosaic floor shimmering through, caustics, and a soft turquoise glow at night.
 */
export function poolBasinWaterMaterial(): THREE.ShaderMaterial {
  return poolWater ??= new THREE.ShaderMaterial({
    uniforms: { uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlow;
      varying vec3 vWorld;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
      }
      float caustic(vec2 p, float t) {
        vec2 q = p + vec2(vn(p * 0.8 + t * 0.15), vn(p * 0.8 - t * 0.12)) * 1.6;
        float v = sin(q.x * 3.1 + t) + sin(q.y * 2.7 - t * 1.3) + sin((q.x + q.y) * 2.3 + t * 0.7);
        return pow(1.0 - abs(v) / 3.0, 7.0);
      }
      void main() {
        vec2 w = vWorld.xz;
        vec2 p = w * 6.0;
        vec2 tp = p + vec2(sin(p.y * 0.9 + uTime * 0.9), cos(p.x * 0.8 + uTime * 0.8)) * 0.06;
        vec2 f = fract(tp);
        float grout = 1.0 - smoothstep(0.03, 0.08, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
        vec3 col = mix(vec3(0.2, 0.6, 0.75), vec3(0.13, 0.45, 0.62), grout * 0.55);
        col *= 0.9 + 0.12 * vn(w * 0.7 + uTime * 0.03);
        col += vec3(0.75, 1.0, 1.0) * caustic(w * 2.2, uTime * 0.8) * 0.36;
        // Lit from below at night, without blooming the whole basin
        col = col * (1.0 - 0.6 * uGlow) + vec3(0.03, 0.2, 0.3) * uGlow;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

let foamMat: THREE.MeshBasicMaterial | undefined;
function foamMaterial(): THREE.MeshBasicMaterial {
  return foamMat ??= new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
}

/** White water where a slide pours in, swelling and settling. */
export function addSplash(group: THREE.Object3D, x: number, z: number, y = POOL_WATER_Y + 0.003): (t: number) => void {
  const foam = new THREE.Mesh(new THREE.CircleGeometry(0.17, 20), foamMaterial());
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(x, y, z);
  foam.userData.noAO = true;
  group.add(foam);
  const drops = Array.from({ length: 4 }, (_, i) => {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), foamMaterial());
    drop.userData.noAO = true;
    drop.userData.phase = i / 4;
    group.add(drop);
    return drop;
  });
  return (t: number) => {
    const s = 1 + Math.sin(t * 3.1) * 0.12;
    foam.scale.set(s, s, 1);
    drops.forEach((drop, i) => {
      const k = (t * 0.9 + drop.userData.phase) % 1;
      const a = i * Math.PI / 2 + 0.6;
      drop.position.set(x + Math.cos(a) * 0.12 * k, y + Math.sin(k * Math.PI) * 0.12, z + Math.sin(a) * 0.12 * k);
    });
  };
}

/** Pool tile: walls only where the basin ends, water reaching right across to its neighbours. */
export function buildPoolBasin(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const group = new THREE.Group();
  // Built in grid space: undo the placed rotation so sides match the masks
  const root = new THREE.Group();
  root.rotation.y = (ctx?.rotation ?? 0) * Math.PI / 2;
  group.add(root);
  const batch = new StaticGeometryBatcher();
  const open = ctx?.sameTypeMask ?? 0;
  const corners = ctx?.poolCorners ?? 0;
  const inlets = ctx?.poolInlets ?? 0;
  const tiles = poolTileMaterial();
  const coping = pastelMaterial(COPING_COLORS[(ctx?.poolSeed ?? seed) % COPING_COLORS.length]);
  const exposed = (side: number) => !(open & (1 << side));
  const edge = 0.5 - WALL_T / 2;
  const copingAt = 0.5 - COPING_W / 2 + 0.012;

  SLIDE_SIDES.forEach(([dx, dz], side) => {
    if (!exposed(side)) return;
    const along = dx === 0;
    box(batch, tiles, along ? [1, POOL_WALL_H, WALL_T] : [WALL_T, POOL_WALL_H, 1], [dx * edge, POOL_WALL_H / 2, dz * edge], 2.2);
    box(batch, coping, along ? [1.02, COPING_H, COPING_W] : [COPING_W, COPING_H, 1.02],
      [dx * copingAt, POOL_WALL_H + COPING_H / 2, dz * copingAt]);
    // Waterline tiles just inside the coping
    const line = 0.5 - WALL_T - 0.008;
    box(batch, pastelMaterial(WATERLINE), along ? [1, 0.016, 0.018] : [0.018, 0.016, 1],
      [dx * line, POOL_WATER_Y + 0.004, dz * line]);
  });
  // Inner corners of an L-shaped basin: a post closes the gap between the two walls
  CORNERS.forEach(([cx, cz], i) => {
    if (exposed(i) || exposed((i + 1) % 4) || corners & (1 << i)) return;
    box(batch, tiles, [WALL_T, POOL_WALL_H, WALL_T], [cx * edge, POOL_WALL_H / 2, cz * edge], 2.2);
    box(batch, coping, [COPING_W, COPING_H, COPING_W], [cx * copingAt, POOL_WALL_H + COPING_H / 2, cz * copingAt]);
  });

  // Water from wall to wall, edge to edge where the basin goes on
  const x0 = exposed(3) ? -0.5 + WALL_T : -0.5, x1 = exposed(1) ? 0.5 - WALL_T : 0.5;
  const z0 = exposed(0) ? -0.5 + WALL_T : -0.5, z1 = exposed(2) ? 0.5 - WALL_T : 0.5;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), poolBasinWaterMaterial());
  water.userData.waterSurface = true;
  water.rotation.x = -Math.PI / 2;
  water.position.set((x0 + x1) / 2, POOL_WATER_Y, (z0 + z1) / 2);
  water.userData.noAO = true;
  root.add(water);

  // A chrome ladder over the edge, now and then
  const ladderSide = [0, 1, 2, 3].find(exposed);
  if (ladderSide !== undefined && seed % 5 === 0) {
    const [dx, dz] = SLIDE_SIDES[ladderSide];
    const tx = Math.abs(dz), tz = Math.abs(dx);
    for (const off of [-0.07, 0.07]) {
      batch.add(chromeMaterial(), new THREE.TorusGeometry(0.055, 0.01, 6, 12, Math.PI), {
        pos: [dx * edge + tx * off, POOL_WALL_H + COPING_H, dz * edge + tz * off],
        rot: [0, dx === 0 ? Math.PI / 2 : 0, 0]
      });
    }
  }
  batch.flushInto(root);

  const motions: ((t: number) => void)[] = [];
  SLIDE_SIDES.forEach(([dx, dz], side) => {
    if (inlets & (1 << side)) motions.push(addSplash(root, dx * 0.3, dz * 0.3));
  });
  // A swim ring drifting on some tiles
  if (seed % 11 === 3 && !inlets) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.032, 8, 18), lacquer(RING_COLORS[(seed >> 3) % RING_COLORS.length]));
    ring.rotation.x = -Math.PI / 2;
    root.add(ring);
    const phase = (seed % 13) * 0.5;
    motions.push(t => {
      ring.position.set(Math.sin(t * 0.21 + phase) * 0.18, POOL_WATER_Y + 0.01 + Math.sin(t * 1.3 + phase) * 0.006,
        Math.cos(t * 0.17 + phase) * 0.18);
      ring.rotation.z = t * 0.1 + phase;
    });
  }
  if (motions.length) {
    group.userData.animateRide = (t: number) => motions.forEach(m => m(t));
    group.userData.animateRide(0);
  }
  if (seed % 5 === 2) group.userData.bubbleEmitter = new THREE.Vector3(0, POOL_WATER_Y, 0);
  if (seed % 4 === 1) {
    group.userData.nightLightOffset = new THREE.Vector3(0, 0.3, 0);
    group.userData.nightLightColor = 0x7fe8ff;
    group.userData.nightLightPriority = 1;
  }
  return group;
}

const ORIGINAL_TOWER_COLORS = [0x74c9c4, 0xe981b9, 0xb7a6eb] as const;
const ORIGINAL_BOARD_COLORS = [0xe75d50, 0xffa43e, 0xe75d50] as const;
// Surreal-Test: warm pastels instead of teal, red and orange
const SURREAL_TOWER_COLORS = [0xf7bba0, 0xf3a7bb, 0xf5cda6] as const;
const SURREAL_BOARD_COLORS = [0xe99c9c, 0xf2b48c, 0xe995a8] as const;
// Original railings and ladder are chromeMaterial(), not a flat colour
const SURREAL_RAILING_COLOR = 0xf1d9b4;

/** Diving tower: a platform and a springboard reaching out over the neighbouring pool. */
export function buildDivingTower(seed: number, _level: number, ctx?: AdjacencyContext): THREE.Group {
  const group = new THREE.Group();
  const root = new THREE.Group();
  root.rotation.y = (ctx?.rotation ?? 0) * Math.PI / 2;
  group.add(root);
  // Face the pool: the side it was turned to if there is water, else any pool side
  const pools = ctx?.poolMask ?? 0;
  const wanted = (2 + (ctx?.rotation ?? 0)) % 4;
  const side = pools & (1 << wanted) ? wanted : [0, 1, 2, 3].find(s => pools & (1 << s)) ?? wanted;
  const face = new THREE.Group();
  face.rotation.y = (2 - side) * Math.PI / 2;
  root.add(face);

  const batch = new StaticGeometryBatcher();
  const body = pastelMaterial((surrealMode() ? SURREAL_TOWER_COLORS : ORIGINAL_TOWER_COLORS)[seed % ORIGINAL_TOWER_COLORS.length]);
  const cream = pastelMaterial(0xfff1df);
  const board = lacquer((surrealMode() ? SURREAL_BOARD_COLORS : ORIGINAL_BOARD_COLORS)[seed % ORIGINAL_BOARD_COLORS.length]);
  // Surreal-Test: pale gold railings and ladder, the chrome reads nearly black
  const chrome = surrealMode() ? pastelMaterial(SURREAL_RAILING_COLOR) : chromeMaterial();
  const top = 1.05;

  // Tiled foot and two pillars carrying the high platform
  box(batch, poolTileMaterial(), [0.86, 0.05, 0.86], [0, 0.025, 0], 2.2);
  for (const x of [-0.2, 0.2]) {
    box(batch, body, [0.09, top, 0.09], [x, top / 2, -0.18]);
    box(batch, body, [0.07, top - 0.1, 0.07], [x, (top - 0.1) / 2, 0.12]);
  }
  box(batch, body, [0.5, 0.05, 0.08], [0, top * 0.55, -0.18]);
  // High platform with a striped tongue over the water
  box(batch, cream, [0.52, 0.05, 0.5], [0, top, -0.04]);
  box(batch, board, [0.26, 0.035, 0.62], [0, top + 0.02, 0.5]);
  box(batch, cream, [0.26, 0.006, 0.05], [0, top + 0.04, 0.78]);
  box(batch, body, [0.08, 0.06, 0.08], [0, top - 0.04, 0.28]);
  // Railings round the platform, open towards the water
  for (const x of [-0.25, 0.25]) {
    for (const z of [-0.27, 0.0, 0.19]) box(batch, chrome, [0.014, 0.2, 0.014], [x, top + 0.12, z]);
    box(batch, chrome, [0.014, 0.014, 0.48], [x, top + 0.22, -0.04]);
  }
  box(batch, chrome, [0.5, 0.014, 0.014], [0, top + 0.22, -0.28]);
  // Ladder up the back
  for (const x of [-0.08, 0.08]) box(batch, chrome, [0.016, top + 0.2, 0.016], [x, (top + 0.2) / 2, -0.4]);
  for (let y = 0.12; y < top; y += 0.11) box(batch, chrome, [0.16, 0.012, 0.012], [0, y, -0.4]);
  // Pennant mast with a lamp
  box(batch, cream, [0.02, 0.42, 0.02], [0.22, top + 0.21, -0.26]);
  batch.add(board, new THREE.ConeGeometry(0.05, 0.16, 3).rotateZ(-Math.PI / 2), { pos: [0.3, top + 0.36, -0.26], scale: [1, 1, 0.25] });
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.035, 10, 8), { pos: [0.22, top + 0.44, -0.26] });
  // Springboard stand to the side, low over the water
  box(batch, body, [0.16, 0.26, 0.2], [-0.3, 0.13, 0.25]);
  box(batch, cream, [0.18, 0.02, 0.22], [-0.3, 0.27, 0.25]);
  batch.flushInto(face);

  const spring = new THREE.Group();
  spring.position.set(-0.3, 0.29, 0.2);
  face.add(spring);
  const plank = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.022, 0.72), board);
  plank.position.set(0, 0, 0.34);
  plank.castShadow = true;
  spring.add(plank);
  const phase = (seed % 11) * 0.7;
  group.userData.animateRide = (t: number) => {
    // A slow, springy wobble: someone just jumped
    const k = (t * 0.18 + phase) % 1;
    spring.rotation.x = Math.sin(k * Math.PI * 10) * 0.05 * Math.max(0, 1 - k * 3);
  };
  group.userData.animateRide(0);
  group.userData.nightLightOffset = new THREE.Vector3(0, top + 0.4, 0);
  group.userData.nightLightColor = 0xffd6a8;
  group.userData.nightLightPriority = 1;
  return group;
}

import * as THREE from 'three';
import { surrealMode } from '../surrealFlag';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { N, E, S, W, type AdjacencyContext } from '../AdjacencyResolver';
import { createRng } from '../../utils/prng';
import { applyWorldProportionalUVs, getDreamTexture } from '../textures/pixelTextureFactory';
import { withCloudShadow } from '../shaders/cloudShadow';
import { filmGlowFx, markFilmEmitter } from '../shaders/filmGlow';
import { shimmerFx, withMaterialShimmer } from '../shaders/materialShimmer';
import { addPaneCoordinates, WINDOW_INTERIOR } from '../shaders/architectureGlass';
import { ensurePrismaJoint, type PrismaJoint } from '../shaders/prismaFusion';

const STUCCO_UV_SCALE = 1.1;
// Land structures stand on the meadow plateau (DRY_LAND_HEIGHT); hovering water
// structures reach down to the water plane from there.
export const LAND_TO_WATER = -0.22;

// ---------------------------------------------------------------------------
// Shared dream materials & animated FX uniforms
// ---------------------------------------------------------------------------

/** Updated once per frame by the SceneManager; shared by all dream shaders. */
export const dreamFxUniforms = {
  uTime: { value: 0 },
  uGlow: { value: 0.8 }, // 0 = pale morning, 1 = deep night
  uMood: { value: 0.5 },
  // 1 = Surreal-Test; read at every upload, so the HUD toggle switches live
  uSurreal: { get value(): number { return Number(surrealMode()); } }
};

/**
 * Surreal-Test only: small lights glimmer by day and glow calmly at night, the
 * Portalbahn's curve (mysticKit's calmGlow), just under the night bloom
 * threshold. The pale glass is tinted towards its light colour so it does not
 * read white in the sun. "Original" keeps the material as it is.
 */
function calmInSurreal(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = shader => {
    shader.uniforms.uGlow = dreamFxUniforms.uGlow;
    shader.uniforms.uSurreal = dreamFxUniforms.uSurreal;
    shader.uniforms.uLampColor = { value: material.emissive };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;\nuniform float uSurreal;\nuniform vec3 uLampColor;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uSurreal > 0.5) {
          totalEmissiveRadiance = uLampColor * (0.2 + smoothstep(0.12, 0.6, uGlow) * 0.72) * 0.92;
          diffuseColor.rgb *= mix(vec3(1.0), uLampColor, 0.5) * 0.75;
        }`);
    markFilmEmitter(shader);
  };
  material.customProgramCacheKey = () => 'dreamcore-calm-lamps-v2';
}

export const PASTEL = {
  mint: 0xa9dcc0,
  mustard: 0xeccb6a,
  peach: 0xf5ad84,
  pink: 0xf3a7bb,
  lilac: 0xc9b6e4,
  coral: 0xf1907e,
  cream: 0xf6ead6,
  rose: 0xe98fae,
  salmon: 0xf7b49d,
  apricot: 0xf8a467
} as const;

const pastelCache = new Map<number, THREE.MeshStandardMaterial>();

function plaster(color: THREE.ColorRepresentation): THREE.MeshStandardMaterial {
  return withMaterialShimmer(withCloudShadow(new THREE.MeshStandardMaterial({
    map: getDreamTexture('pastelStucco'), color, roughness: 0.86, metalness: 0
  })), 'plaster');
}

/** Matte pastel plaster with a fine stucco grain; one material per tint. */
export function pastelMaterial(color: number): THREE.MeshStandardMaterial {
  let mat = pastelCache.get(color);
  if (!mat) {
    mat = plaster(color);
    pastelCache.set(color, mat);
  }
  return mat;
}

const liftedCache = new Map<string, THREE.MeshStandardMaterial>();
/**
 * Pastel plaster with a faint light of its own colour, so tall walls that the
 * camera mostly sees from their shaded side stay pale instead of turning grey.
 */
export function shadeLiftedPastel(color: number, lift = 0.16): THREE.MeshStandardMaterial {
  const key = `${color}/${lift}`;
  let mat = liftedCache.get(key);
  if (!mat) {
    mat = withMaterialShimmer(withCloudShadow(new THREE.MeshStandardMaterial({
      map: getDreamTexture('pastelStucco'), color, roughness: 0.86, metalness: 0,
      emissive: color, emissiveIntensity: lift
    })), 'plaster');
    liftedCache.set(key, mat);
  }
  return mat;
}

const houseWallCache = new Map<string, THREE.MeshStandardMaterial>();

/** Wall plaster of a house (or a shop fused to one), `toCream` paler for upper storeys. */
export function houseWallMaterial(base: number, toCream = 0): THREE.MeshStandardMaterial {
  const t = Math.round(toCream * 20) / 20;
  const key = `${base}:${t}`;
  let mat = houseWallCache.get(key);
  if (!mat) {
    mat = plaster(new THREE.Color(base).lerp(new THREE.Color(PASTEL.cream), t));
    houseWallCache.set(key, mat);
  }
  return mat;
}

/** Window glass: dark by morning, warm and blooming at dusk and night. */
export const sharedWindowMaterial = new THREE.MeshStandardMaterial({
  color: 0x3a3350,
  emissive: 0xffb27a,
  emissiveIntensity: 0.0,
  roughness: 0.35
});

/*
 * Living windows: every window pane carries its own id in its UVs (written by
 * the StaticGeometryBatcher). Lights come on one by one as dusk deepens, now
 * and then a room switches on or off, and a few rooms flicker blue from a TV.
 */
sharedWindowMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uTime = dreamFxUniforms.uTime;
  shader.uniforms.uGlow = dreamFxUniforms.uGlow;
  shader.uniforms.uMaterialShimmer = shimmerFx.uMaterialShimmer;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
attribute vec2 paneUv;
varying vec2 vPaneUv;
varying vec2 vWinId;`)
    .replace('#include <uv_vertex>', `#include <uv_vertex>
vPaneUv = paneUv;
vWinId = uv;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec2 vWinId;
      uniform float uTime;
      uniform float uGlow;
      ${WINDOW_INTERIOR}
      float winHash(float n) { return fract(sin(n) * 43758.5453); }`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float h = fract(sin(dot(vWinId, vec2(12.9898, 78.233))) * 43758.5453);
        float h2 = fract(h * 17.31 + 0.13);
        // Each room has its own bedtime: lights appear gradually with the glow
        float threshold = 0.18 + h * 0.55;
        float on = smoothstep(threshold, threshold + 0.06, uGlow);
        // Every half minute or so a room may change its mind
        float slot = floor(uTime / (18.0 + h2 * 30.0) + h * 13.0);
        on *= step(0.2, winHash(slot * 91.7 + h * 311.0));
        vec3 warm = totalEmissiveRadiance * mix(vec3(1.0, 0.86, 0.72), vec3(1.0, 0.82, 1.0), step(0.7, h2));
        // A few rooms: the blue flicker of a television
        float tv = step(0.86, h2);
        float cut = 0.45 + 0.55 * winHash(floor(uTime * 3.0 + h * 50.0));
        float flick = cut * (0.8 + 0.2 * sin(uTime * 23.0 + h * 40.0));
        vec3 tvCol = vec3(0.45, 0.66, 1.0) * dot(totalEmissiveRadiance, vec3(0.33)) * 1.2 * flick;
        totalEmissiveRadiance = mix(warm, tvCol, tv) * on;
        if (uMaterialShimmer) {
          windowInterior(inverseTransformDirection(normal, viewMatrix), h, diffuseColor.rgb, totalEmissiveRadiance);
        }
      }`);
  markFilmEmitter(shader);
};
sharedWindowMaterial.customProgramCacheKey = () => 'dreamcore-living-windows-v2';

/*
 * The "Original" look of the small lights. Surreal-Test overrides it in the
 * shader (calmInSurreal); keep these when the A/B toggle is retired.
 */
export const ORIGINAL_LAMP_COLOR = 0xfff1e0;
export const ORIGINAL_LAMP_EMISSIVE = 0xffc08a;
export const ORIGINAL_LAMP_EMISSIVE_INTENSITY = 2.0; // until the first mood update
/** Emissive intensity over the day: base + uGlow * perGlow. */
export const ORIGINAL_LAMP_GLOW = { base: 0.6, perGlow: 2.8 };
export const ORIGINAL_ORB_COLOR = 0xffffff;
export const ORIGINAL_ORB_EMISSIVE_INTENSITY = 3.2;
/** Factor on the orb intensity over the day: base + uGlow * perGlow. */
export const ORIGINAL_ORB_GLOW = { base: 0.55, perGlow: 0.6 };

/** Small lantern heads, bollards and lamp posts. */
export const sharedLampMaterial = new THREE.MeshStandardMaterial({
  color: ORIGINAL_LAMP_COLOR,
  emissive: ORIGINAL_LAMP_EMISSIVE,
  emissiveIntensity: ORIGINAL_LAMP_EMISSIVE_INTENSITY,
  roughness: 0.4
});
calmInSurreal(sharedLampMaterial);

let mossRockMat: THREE.MeshStandardMaterial | undefined;
export function mossRockMaterial(): THREE.MeshStandardMaterial {
  return mossRockMat ??= withCloudShadow(new THREE.MeshStandardMaterial({
    map: getDreamTexture('mossRock'), color: 0x8a8796, roughness: 0.95, flatShading: true
  }));
}

let pavingMats: THREE.MeshStandardMaterial[] = [];
const pavingTints = [0xd8d0e4, 0xcbc2da, 0xd2cade, 0xc4bcd6];
export const PAVING_HEIGHT = 0.035;

export function pavingMaterial(variant = 0): THREE.MeshStandardMaterial {
  return pavingMats[variant] ??= withCloudShadow(new THREE.MeshStandardMaterial({
    map: getDreamTexture('dreamPaving'), color: pavingTints[variant], roughness: 0.82
  }));
}

const orbMats = new Map<number, THREE.MeshStandardMaterial>();
/** Self-lit orb glass; emissive far above the bloom threshold. */
export function orbMaterial(color: number): THREE.MeshStandardMaterial {
  let mat = orbMats.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: ORIGINAL_ORB_COLOR,
      emissive: color,
      emissiveIntensity: ORIGINAL_ORB_EMISSIVE_INTENSITY,
      roughness: 0.25
    });
    mat.userData.baseEmissive = ORIGINAL_ORB_EMISSIVE_INTENSITY;
    calmInSurreal(mat);
    orbMats.set(color, mat);
  }
  return mat;
}
export function allOrbMaterials(): THREE.MeshStandardMaterial[] {
  return [...orbMats.values()];
}

// Warm light filling the monolith arches.
const PORTAL_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocal;
  void main() {
    vUv = uv;
    vLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const PORTAL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uGlow;
  uniform bool uFilmGlow;
  uniform vec3 uCore;
  uniform vec3 uEdge;
  varying vec3 vLocal;
  float h(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    // vLocal: x in [-0.5, 0.5], y in [0, 1.8]
    float centre = 1.0 - smoothstep(0.0, 0.62, length(vec2(vLocal.x * 1.25, (vLocal.y - 0.55) * 0.62)));
    float streaks = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float x = (h(fi * 7.1) - 0.5) * 0.8;
      float w = 0.025 + h(fi * 3.3) * 0.05;
      float drift = sin(uTime * (0.25 + h(fi) * 0.3) + fi * 2.0) * 0.06;
      streaks += (1.0 - smoothstep(0.0, w, abs(vLocal.x - x - drift))) * (0.35 + 0.65 * h(fi * 5.7));
    }
    float rise = 0.75 + 0.25 * sin(vLocal.y * 6.0 - uTime * 0.9);
    float shimmer = centre * (0.85 + 0.15 * sin(uTime * 1.3)) + streaks * 0.18 * rise;
    vec3 col = mix(uEdge, uCore, clamp(centre * 1.3, 0.0, 1.0)) * (0.65 + 1.6 * shimmer);
    col *= mix(0.75, 1.35, uGlow);
    gl_FragColor = vec4(col, uFilmGlow ? 1.0 - 0.55 * centre : 1.0);
  }
`;
let portalMat: THREE.ShaderMaterial | undefined;
function portalMaterial(): THREE.ShaderMaterial {
  return portalMat ??= new THREE.ShaderMaterial({
    uniforms: {
      uFilmGlow: filmGlowFx.uFilmGlow,
      uTime: dreamFxUniforms.uTime,
      uGlow: dreamFxUniforms.uGlow,
      uCore: { value: new THREE.Color(2.6, 1.35, 0.55) },
      uEdge: { value: new THREE.Color(1.1, 0.32, 0.36) }
    },
    vertexShader: PORTAL_VERT,
    fragmentShader: PORTAL_FRAG,
    side: THREE.DoubleSide
  });
}

// Soft additive light spilling out of a portal onto the ground.
let spillMat: THREE.ShaderMaterial | undefined;
export function spillMaterial(): THREE.ShaderMaterial {
  return spillMat ??= new THREE.ShaderMaterial({
    uniforms: { uGlow: dreamFxUniforms.uGlow, uColor: { value: new THREE.Color(1.0, 0.5, 0.25) } },
    vertexShader: PORTAL_VERT,
    fragmentShader: /* glsl */ `
      uniform float uGlow;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float d = length((vUv - 0.5) * vec2(1.0, 1.6));
        float a = pow(1.0 - smoothstep(0.0, 0.5, d), 2.0) * mix(0.25, 0.6, uGlow);
        gl_FragColor = vec4(uColor * a, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
}

/**
 * „Tür ins Nichts“: the door frame shows a different sky than the world around it.
 * Sampled in screen space so it feels like looking through, not at, a picture.
 */
const ELSEWHERE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uMood;
  uniform float uKind;
  varying vec2 vUv;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    vec2 sp = gl_FragCoord.xy / 420.0;
    // The world outside is the opposite mood: night doors in daylight, day doors at night.
    float other = 1.0 - uMood;
    vec3 dayTop = vec3(0.36, 0.62, 1.0), dayBot = vec3(1.0, 0.86, 0.80);
    vec3 nightTop = vec3(0.02, 0.02, 0.10), nightBot = vec3(0.16, 0.07, 0.30);
    float k = clamp(other * 1.4 - 0.2, 0.0, 1.0);
    vec3 col = mix(mix(dayBot, nightBot, k), mix(dayTop, nightTop, k), vUv.y);
    if (uKind < 0.5) {
      // Drifting pastel clouds
      float c = noise(sp * 3.0 + vec2(uTime * 0.03, 0.0)) * 0.6 + noise(sp * 7.0 - vec2(uTime * 0.05, 0.0)) * 0.4;
      col = mix(col, vec3(1.0, 0.95, 0.98) * mix(1.0, 0.35, k), smoothstep(0.55, 0.8, c) * 0.85);
    } else if (uKind < 1.5) {
      // Huge low planet
      vec2 pc = vUv - vec2(0.55, 0.28);
      float pl = length(pc * vec2(1.0, 0.7));
      float body = 1.0 - smoothstep(0.30, 0.31, pl);
      vec3 planet = mix(vec3(1.0, 0.55, 0.55), vec3(1.0, 0.85, 0.6), smoothstep(-0.2, 0.3, pc.y + sin(pc.x * 30.0) * 0.01));
      col = mix(col, planet, body);
      col += vec3(1.0, 0.6, 0.7) * (1.0 - smoothstep(0.3, 0.55, pl)) * 0.3;
    } else {
      // Setting sun on a mirror horizon
      vec2 sc = vUv - vec2(0.5, 0.36);
      float sun = 1.0 - smoothstep(0.17, 0.18, length(sc));
      float bands = step(0.5, fract(vUv.y * 22.0)) * step(vUv.y, 0.36);
      col = mix(col, vec3(1.6, 0.8, 0.45), sun * (1.0 - bands));
      col = mix(col, vec3(0.30, 0.18, 0.45), step(vUv.y, 0.22));
    }
    vec2 sg = floor(sp * 60.0);
    float star = step(0.985, hash(sg)) * (0.6 + 0.4 * sin(uTime * 2.0 + hash(sg) * 40.0));
    col += vec3(star) * k * 1.4;
    gl_FragColor = vec4(col * 1.15, 1.0);
  }
`;
const elsewhereMats: THREE.ShaderMaterial[] = [];
export function elsewhereMaterial(kind: number): THREE.ShaderMaterial {
  return elsewhereMats[kind] ??= new THREE.ShaderMaterial({
    uniforms: {
      uTime: dreamFxUniforms.uTime,
      uMood: dreamFxUniforms.uMood,
      uKind: { value: kind }
    },
    vertexShader: PORTAL_VERT,
    fragmentShader: ELSEWHERE_FRAG,
    side: THREE.DoubleSide
  });
}

// ---------------------------------------------------------------------------
// Geometry batching
// ---------------------------------------------------------------------------

/**
 * Collects static primitives per material, applies local transforms, generates
 * world-proportional UVs and merges into one low-draw-call mesh per material.
 */
export class StaticGeometryBatcher {
  private windowCenters: number[] = [];
  private repeated: THREE.Mesh[] = [];
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private tmpMat = new THREE.Matrix4();
  private tmpQuat = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler();
  private tmpPos = new THREE.Vector3();
  private tmpScale = new THREE.Vector3(1, 1, 1);

  public add(
    material: THREE.Material,
    geometry: THREE.BufferGeometry,
    opts: {
      pos?: [number, number, number];
      rot?: [number, number, number];
      scale?: [number, number, number];
      uvScale?: number;
      prismaJoint?: PrismaJoint;
    } = {}
  ): void {
    const pos = opts.pos ?? [0, 0, 0];
    const rot = opts.rot ?? [0, 0, 0];
    const scale = opts.scale ?? [1, 1, 1];
    const uvScale = opts.uvScale ?? STUCCO_UV_SCALE;

    this.tmpPos.set(pos[0], pos[1], pos[2]);
    this.tmpEuler.set(rot[0], rot[1], rot[2]);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.tmpScale.set(scale[0], scale[1], scale[2]);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);

    const baked = applyWorldProportionalUVs(geometry.clone().applyMatrix4(this.tmpMat), uvScale);
    geometry.dispose();

    for (const key of Object.keys(baked.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') baked.deleteAttribute(key);
    }
    if (opts.prismaJoint) ensurePrismaJoint(baked, opts.prismaJoint);
    // Window panes: one constant id per pane so the living-window shader can
    // switch each room on its own (windows have no texture map)
    if (material === sharedWindowMaterial) {
      this.windowCenters.push(...pos);
      addPaneCoordinates(baked);
      const uv = baked.getAttribute('uv') as THREE.BufferAttribute | undefined;
      if (uv) {
        const a = Math.random() * 97.0, b = Math.random() * 89.0;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, a, b);
      }
    }

    const list = this.buckets.get(material);
    if (list) list.push(baked);
    else this.buckets.set(material, [baked]);
  }

  // Keep a pickable local mesh for previews and moving buildings. The scene
  // draws equal prototypes together, with each original world transform.
  public addRepeated(material: THREE.Material, geometry: THREE.BufferGeometry, opts: {
    pos: [number, number, number]; rot?: [number, number, number]; uvScale?: number;
  }): void {
    const primitive = geometry as THREE.BufferGeometry & { parameters: object };
    const density = opts.uvScale ?? STUCCO_UV_SCALE;
    const mesh = new THREE.Mesh(applyWorldProportionalUVs(geometry, density), material);
    mesh.userData.instanceKind = JSON.stringify([geometry.type, primitive.parameters, density]);
    mesh.position.set(...opts.pos);
    if (opts.rot) mesh.rotation.set(...opts.rot);
    mesh.castShadow = mesh.receiveShadow = true;
    this.repeated.push(mesh);
  }

  public flushInto(target: THREE.Group): void {
    for (const mesh of this.repeated) target.add(mesh);
    this.repeated.length = 0;
    for (const [mat, geos] of this.buckets.entries()) {
      if (geos.length === 0) continue;
      // Pieces sharing the same paint must have matching attributes to merge.
      if (geos.length > 1 && geos.some(g => g.hasAttribute('aPrismaJoint'))) {
        for (const g of geos) ensurePrismaJoint(g);
      }
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (geos.length > 1) for (const g of geos) g.dispose();
      if (merged) {
        const mesh = new THREE.Mesh(merged, mat);
        if (mat === sharedWindowMaterial) {
          mesh.userData.windowCenters = this.windowCenters;
          this.windowCenters = [];
        }
        mesh.userData.batchStatic = true;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        target.add(mesh);
      }
    }
    this.buckets.clear();
  }
}

type Point3 = [number, number, number];

function edgeDirection(side: number) {
  return { dx: Number(side === E) - Number(side === W), dz: Number(side === S) - Number(side === N) };
}

export function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

/** Rounded arch outline (U-shape) in the XY plane, opening at the bottom. */
function archShape(outerHalf: number, innerHalf: number, springY: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-outerHalf, 0);
  s.lineTo(-innerHalf, 0);
  s.lineTo(-innerHalf, springY);
  s.absarc(0, springY, innerHalf, Math.PI, 0, true);
  s.lineTo(innerHalf, 0);
  s.lineTo(outerHalf, 0);
  s.lineTo(outerHalf, springY);
  s.absarc(0, springY, outerHalf, 0, Math.PI, false);
  s.lineTo(-outerHalf, 0);
  return s;
}

function archOpeningGeometry(half: number, springY: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-half, 0);
  s.lineTo(half, 0);
  s.lineTo(half, springY);
  s.absarc(0, springY, half, 0, Math.PI, false);
  s.lineTo(-half, 0);
  return new THREE.ShapeGeometry(s, 24);
}

export function addLampPost(batch: StaticGeometryBatcher, x: number, z: number, height: number, base = 0): void {
  batch.addRepeated(pastelMaterial(PASTEL.cream), new THREE.CylinderGeometry(0.018, 0.024, height, 6), {
    pos: [x, base + height / 2, z]
  });
  batch.addRepeated(sharedLampMaterial, new THREE.SphereGeometry(0.045, 10, 8), { pos: [x, base + height + 0.03, z] });
}

// ---------------------------------------------------------------------------
// 2. Spire-Turm
// ---------------------------------------------------------------------------

const SPIRE_COLORS = [PASTEL.pink, PASTEL.coral, PASTEL.salmon, PASTEL.rose, PASTEL.pink, PASTEL.apricot];

function addRibbedShaft(
  batch: StaticGeometryBatcher, mat: THREE.Material, ribMat: THREE.Material,
  shape: number, x: number, z: number, y0: number, height: number, radius: number, taper: number
): number {
  const floors = Math.max(4, Math.round(height / 0.11));
  const fh = height / floors;
  for (let i = 0; i < floors; i++) {
    const t = i / floors;
    const r = radius * (1 - taper * t);
    const y = y0 + i * fh;
    if (shape === 0) {
      batch.add(mat, new THREE.BoxGeometry(r * 2, fh * 0.78, r * 2), { pos: [x, y + fh * 0.39, z] });
      batch.add(ribMat, new THREE.BoxGeometry(r * 2.24, fh * 0.22, r * 2.24), { pos: [x, y + fh * 0.89, z] });
    } else {
      const sides = shape === 1 ? 20 : 8;
      batch.add(mat, new THREE.CylinderGeometry(r, r, fh * 0.78, sides), { pos: [x, y + fh * 0.39, z] });
      batch.add(ribMat, new THREE.CylinderGeometry(r * 1.13, r * 1.13, fh * 0.22, sides), { pos: [x, y + fh * 0.89, z] });
    }
  }
  return y0 + height;
}

/**
 * Slender, finely ribbed 1980s retro-futurist tower. Level 2 adds height and
 * a second setback. Four spires in a 2×2 fuse into one mega spire.
 */
export function buildPinkSpireMesh(seed: number, level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const color = pick(rng, SPIRE_COLORS);
  const body = pastelMaterial(color);
  const rib = pastelMaterial(new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35).getHex());
  const podium = pastelMaterial(PASTEL.cream);
  const cluster = adjacency?.cluster2x2;

  if (cluster?.isPartOf2x2) {
    // Shared podium terrace across all four tiles.
    batch.add(podium, new THREE.BoxGeometry(1.0, 0.16, 1.0), { pos: [0, 0.08, 0] });
    batch.add(rib, new THREE.BoxGeometry(1.0, 0.04, 1.0), { pos: [0, 0.18, 0] });
    // Outer corner pinnacle
    const px = -cluster.centerX * 0.7, pz = -cluster.centerZ * 0.7;
    batch.add(body, new THREE.CylinderGeometry(0.06, 0.08, 0.9, 6), { pos: [px, 0.65, pz] });
    batch.add(rib, new THREE.ConeGeometry(0.07, 0.35, 6), { pos: [px, 1.27, pz] });
    if (cluster.isAnchor) {
      const cx = cluster.centerX, cz = cluster.centerZ;
      const shape = Math.floor(rng() * 3);
      let top = addRibbedShaft(batch, body, rib, shape, cx, cz, 0.2, 2.4 * (level > 1 ? 1.2 : 1), 0.52, 0.25);
      top = addRibbedShaft(batch, body, rib, shape, cx, cz, top, 1.4, 0.32, 0.35);
      top = addRibbedShaft(batch, rib, body, shape, cx, cz, top, 0.8, 0.19, 0.3);
      batch.add(rib, new THREE.ConeGeometry(0.16, 1.6, shape === 0 ? 4 : 12), {
        pos: [cx, top + 0.8, cz], rot: [0, shape === 0 ? Math.PI / 4 : 0, 0]
      });
      batch.add(rib, new THREE.CylinderGeometry(0.008, 0.012, 0.6, 4), { pos: [cx, top + 1.85, cz] });
      for (const [sx, sz] of [[1, 0], [0, 1]]) {
        batch.add(sharedWindowMaterial, new THREE.BoxGeometry(sx ? 0.04 : 0.02, 1.8, sz ? 0.04 : 0.02), {
          pos: [cx + sx * 0.54, 1.3, cz + sz * 0.54]
        });
      }
      group.userData.nightLightOffset = new THREE.Vector3(cx, 2.4, cz + 0.8);
      group.userData.nightLightColor = 0xff9fb5;
      group.userData.nightLightPriority = 2;
    }
    batch.flushInto(group);
    return group;
  }

  const shape = Math.floor(rng() * 3); // 0 square ribs, 1 round ribs, 2 octagon setbacks
  const lv = Math.max(1, Math.min(2, level));
  const height = (1.5 + rng() * 0.7) * (lv === 2 ? 1.45 : 1);
  const radius = 0.2 + rng() * 0.05;

  batch.add(podium, new THREE.BoxGeometry(0.74, 0.1, 0.74), { pos: [0, 0.05, 0] });
  batch.add(rib, new THREE.BoxGeometry(0.6, 0.06, 0.6), { pos: [0, 0.13, 0] });
  let top = addRibbedShaft(batch, body, rib, shape, 0, 0, 0.16, height * 0.7, radius, 0.18);
  top = addRibbedShaft(batch, body, rib, shape, 0, 0, top, height * 0.3, radius * 0.72, 0.25);
  if (lv === 2) top = addRibbedShaft(batch, rib, body, shape, 0, 0, top, 0.35, radius * 0.5, 0.2);

  const crown = rng();
  if (crown < 0.45) {
    batch.add(rib, new THREE.ConeGeometry(radius * 0.8, 0.9 + rng() * 0.5, shape === 0 ? 4 : 10), {
      pos: [0, top + 0.55, 0], rot: [0, shape === 0 ? Math.PI / 4 : 0, 0]
    });
  } else if (crown < 0.75) {
    // Dome with a glowing orb, like the ribbed towers of the reference
    batch.add(rib, new THREE.SphereGeometry(radius * 0.85, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), { pos: [0, top, 0] });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.55, 18, 14), orbMaterial(0xffa25a));
    orb.position.set(0, top + radius * 0.95, 0);
    orb.castShadow = false;
    group.add(orb);
  } else {
    batch.add(rib, new THREE.CylinderGeometry(0.02, radius * 0.5, 1.1, 6), { pos: [0, top + 0.55, 0] });
    batch.add(body, new THREE.TorusGeometry(radius * 0.55, 0.018, 6, 20), { pos: [0, top + 0.35, 0], rot: [Math.PI / 2, 0, 0] });
  }

  // Vertical glowing slit on the street side
  batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.035, height * 0.55, 0.02), {
    pos: [0, 0.2 + height * 0.35, radius * (shape === 1 ? 1.0 : 1.0) + 0.012]
  });

  batch.flushInto(group);
  group.userData.nightLightOffset = new THREE.Vector3(0, 0.9, 0.45);
  group.userData.nightLightColor = 0xff9fb5;
  group.userData.nightLightPriority = 1;
  return group;
}

// ---------------------------------------------------------------------------
// 3. Monolith-Bogen
// ---------------------------------------------------------------------------

const ORIGINAL_ARCH_COLORS = [PASTEL.pink, PASTEL.coral, PASTEL.rose, PASTEL.salmon];
// Surreal-Test: softer rose and peach, same pick order as above
const SURREAL_ARCH_COLORS = [0xf3b4c2, 0xf6bfa9, 0xeeaaba, 0xf8c9b5];

/** Oversized, softly rounded pink arch filled with warm orange light (2×1). */
export function buildMonolithArchMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const mat = pastelMaterial(pick(rng, surrealMode() ? SURREAL_ARCH_COLORS : ORIGINAL_ARCH_COLORS));
  const trim = pastelMaterial(PASTEL.cream);

  const outer = 0.92, inner = 0.48, spring = 1.15 + rng() * 0.2, depth = 0.5;
  const archGeo = new THREE.ExtrudeGeometry(archShape(outer, inner, spring), {
    depth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 28
  });
  archGeo.translate(0, 0.08, -depth / 2);
  batch.add(mat, archGeo, { uvScale: 0.9 });

  // Two-step plinth
  batch.add(trim, new THREE.BoxGeometry(2.0, 0.05, 0.95), { pos: [0, 0.025, 0] });
  batch.add(mat, new THREE.BoxGeometry(1.95, 0.04, 0.72), { pos: [0, 0.07, 0] });

  // Mossy boulders half-swallowing the base, as if the arch grew out of the cliff
  const rocks = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < rocks; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const r = 0.16 + rng() * 0.16;
    batch.add(mossRockMaterial(), new THREE.DodecahedronGeometry(r, 0), {
      pos: [side * (0.85 + rng() * 0.12), r * 0.55, (rng() - 0.5) * 0.5],
      rot: [rng() * 3, rng() * 3, rng() * 3],
      scale: [1.2, 0.9 + rng() * 0.6, 1]
    });
  }

  // Path joins pave through the opening
  if (adjacency && adjacency.pathConnectMask) {
    batch.add(pavingMaterial(1), new THREE.BoxGeometry(0.9, PAVING_HEIGHT, 1.0), { pos: [0, PAVING_HEIGHT / 2, 0], uvScale: 1 });
  }
  batch.flushInto(group);

  const portal = new THREE.Mesh(archOpeningGeometry(inner + 0.02, spring), portalMaterial());
  portal.position.set(0, 0.08, 0);
  group.add(portal);

  for (const z of [-0.75, 0.75]) {
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.1), spillMaterial());
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(0, 0.05, z);
    spill.userData.noAO = true;
    group.add(spill);
  }

  if (rng() > 0.4) {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 14), orbMaterial(0xff9b6a));
    orb.position.set(0, spring + outer + 0.42, 0);
    orb.userData.isFloatingOrb = true;
    orb.userData.baseY = orb.position.y;
    orb.userData.orbPhase = rng() * Math.PI * 2;
    group.add(orb);
  }

  group.userData.nightLightOffset = new THREE.Vector3(0, 0.8, 0.7);
  group.userData.nightLightColor = 0xff9a4a;
  group.userData.nightLightPriority = 3;
  return group;
}

// ---------------------------------------------------------------------------
// 4. Schwebender Orb
// ---------------------------------------------------------------------------

const ORB_COLORS = [0xffa25a, 0xff8fb0, 0xffc08a, 0xff7a6b, 0xe0a8ff];
const orbGeos = new Map<number, THREE.SphereGeometry>();
function orbGeometry(radius: number): THREE.SphereGeometry {
  let geo = orbGeos.get(radius);
  if (!geo) orbGeos.set(radius, geo = new THREE.SphereGeometry(radius, 24, 18));
  return geo;
}

/** Warm glowing sphere breathing slowly above a pedestal or over still water. */
export function buildFloatingOrbMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const color = pick(rng, ORB_COLORS);
  const radius = [0.17, 0.21, 0.26][Math.floor(rng() * 3)];
  const onWater = Boolean(adjacency?.onWater);
  const style = Math.floor(rng() * 3);
  let hover = 0.95 + rng() * 0.45;

  if (onWater) {
    // Faint ripple rings on the water surface below
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.32, 32), spillMaterial());
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = LAND_TO_WATER + 0.02;
    ring.userData.noAO = true;
    group.add(ring);
    hover += 0.1;
  } else if (style === 0) {
    const plinth = pastelMaterial(pick(rng, [PASTEL.cream, PASTEL.lilac, PASTEL.pink]));
    batch.add(plinth, new THREE.CylinderGeometry(0.2, 0.24, 0.12, 20), { pos: [0, 0.06, 0] });
    batch.add(plinth, new THREE.CylinderGeometry(0.1, 0.13, 0.32, 20), { pos: [0, 0.28, 0] });
    batch.add(pastelMaterial(PASTEL.cream), new THREE.TorusGeometry(0.15, 0.025, 8, 24), { pos: [0, 0.46, 0], rot: [Math.PI / 2, 0, 0] });
  } else if (style === 1) {
    const plinth = pastelMaterial(pick(rng, [PASTEL.mint, PASTEL.peach, PASTEL.cream]));
    batch.add(plinth, new THREE.BoxGeometry(0.42, 0.08, 0.42), { pos: [0, 0.04, 0] });
    batch.add(plinth, new THREE.BoxGeometry(0.28, 0.22, 0.28), { pos: [0, 0.19, 0] });
    batch.add(pastelMaterial(PASTEL.cream), new THREE.BoxGeometry(0.34, 0.03, 0.34), { pos: [0, 0.315, 0] });
  } else {
    // Bare mossy stone the orb seems to have lifted out of
    batch.add(mossRockMaterial(), new THREE.DodecahedronGeometry(0.22, 0), {
      pos: [0, 0.06, 0], rot: [rng() * 3, rng() * 3, rng() * 3], scale: [1.3, 0.55, 1.1]
    });
  }
  batch.flushInto(group);

  const orb = new THREE.Mesh(orbGeometry(radius), orbMaterial(color));
  orb.position.y = hover + (onWater ? LAND_TO_WATER : 0);
  orb.castShadow = false;
  orb.receiveShadow = false;
  orb.userData.instanceKind = `dream-orb/${radius}`;
  orb.userData.isFloatingOrb = true;
  orb.userData.baseY = orb.position.y;
  orb.userData.orbPhase = rng() * Math.PI * 2;
  group.add(orb);

  group.userData.nightLightOffset = new THREE.Vector3(0, orb.position.y, 0);
  group.userData.nightLightColor = color;
  group.userData.nightLightPriority = 2;
  return group;
}

// ---------------------------------------------------------------------------
// 5b. Bogenbrücke
// ---------------------------------------------------------------------------

/** Smooth lilac-grey stone arch bridge spanning local Z, with two lamp posts. */
export function buildDreamBridgeMesh(seed: number, _level = 1): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const stone = pavingMaterial(1);
  const trim = pastelMaterial(PASTEL.cream);

  const half = 0.6, ends = 0.25, crown = 0.47;
  const profile = new THREE.Shape();
  profile.moveTo(-half, -0.3);
  profile.lineTo(-half, ends);
  profile.quadraticCurveTo(0, crown + (crown - ends), half, ends);
  profile.lineTo(half, -0.3);
  profile.lineTo(0.4, -0.3);
  profile.absarc(0, -0.3, 0.4, 0, Math.PI, false);
  profile.lineTo(-half, -0.3);
  const body = new THREE.ExtrudeGeometry(profile, { depth: 0.6, bevelEnabled: false, curveSegments: 20 });
  body.translate(0, 0, -0.3);
  body.rotateY(Math.PI / 2);
  batch.add(stone, body, { uvScale: 1 });

  // Parapets following the deck curve
  const deckY = (t: number) => ends + 2 * t * (1 - t) * (crown - ends) * 2;
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const z0 = -half + t0 * 2 * half, z1 = -half + t1 * 2 * half;
    const y0 = deckY(t0), y1 = deckY(t1);
    const len = Math.hypot(z1 - z0, y1 - y0);
    const pitch = Math.atan2(y1 - y0, z1 - z0);
    for (const x of [-0.28, 0.28]) {
      batch.add(trim, new THREE.BoxGeometry(0.05, 0.07, len + 0.01), {
        pos: [x, (y0 + y1) / 2 + 0.05, (z0 + z1) / 2], rot: [-pitch, 0, 0]
      });
    }
  }
  const flip = rng() > 0.5 ? 1 : -1;
  addLampPost(batch, 0.28 * flip, -0.52, 0.42, ends);
  addLampPost(batch, -0.28 * flip, 0.52, 0.42, ends);
  batch.flushInto(group);

  group.userData.nightLightOffset = new THREE.Vector3(0.28 * flip, 0.75, -0.52);
  group.userData.nightLightColor = 0xffc08a;
  group.userData.nightLightPriority = 1;
  return group;
}

// ---------------------------------------------------------------------------
// Signatur: Tür ins Nichts
// ---------------------------------------------------------------------------

/**
 * A freestanding door frame in the meadow. Through it you see another sky:
 * clouds, a giant planet or a banded sunset – always the opposite mood.
 */
export function buildDreamDoorMesh(seed: number, _level = 1): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const frame = pastelMaterial(pick(rng, [PASTEL.cream, PASTEL.mint, PASTEL.lilac, PASTEL.peach]));
  const leafMat = pastelMaterial(pick(rng, [PASTEL.pink, PASTEL.mustard, PASTEL.coral, PASTEL.mint]));

  const ow = 0.5, oh = 1.05, t = 0.07, depth = 0.12;
  batch.add(frame, new THREE.BoxGeometry(t, oh, depth), { pos: [-ow / 2, 0.1 + oh / 2, 0] });
  batch.add(frame, new THREE.BoxGeometry(t, oh, depth), { pos: [ow / 2, 0.1 + oh / 2, 0] });
  batch.add(frame, new THREE.BoxGeometry(ow + t + 0.06, t, depth + 0.03), { pos: [0, 0.1 + oh + t / 2, 0] });
  // Two little steps leading up to nowhere
  batch.add(pastelMaterial(PASTEL.cream), new THREE.BoxGeometry(0.72, 0.05, 0.42), { pos: [0, 0.025, 0.04] });
  batch.add(pastelMaterial(PASTEL.cream), new THREE.BoxGeometry(0.62, 0.05, 0.28), { pos: [0, 0.075, 0.0] });

  // Door leaf, hinged on the left and left ajar
  const ajar = -(0.6 + rng() * 0.7);
  const leafW = ow - t;
  const leaf = new THREE.BoxGeometry(leafW, oh - 0.02, 0.035);
  leaf.translate(leafW / 2, 0, 0);
  leaf.rotateY(ajar);
  batch.add(leafMat, leaf, { pos: [-ow / 2 + t / 2, 0.1 + oh / 2, 0.05] });
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.018, 8, 6), {
    pos: [-ow / 2 + t / 2 + Math.cos(ajar) * (leafW - 0.06), 0.62, 0.05 - Math.sin(ajar) * (leafW - 0.06) + 0.025]
  });
  batch.flushInto(group);

  const kind = Math.floor(rng() * 3);
  const view = new THREE.Mesh(new THREE.PlaneGeometry(ow - t, oh - 0.01), elsewhereMaterial(kind));
  view.position.set(0, 0.1 + oh / 2, 0);
  group.add(view);

  // A thin sheet of the other world's light falls onto the steps
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.9), spillMaterial());
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(0, 0.11, 0.45);
  spill.scale.setScalar(0.7);
  spill.userData.noAO = true;
  group.add(spill);

  group.userData.nightLightOffset = new THREE.Vector3(0, 0.6, 0.4);
  group.userData.nightLightColor = 0xc9b6ff;
  group.userData.nightLightPriority = 2;
  return group;
}

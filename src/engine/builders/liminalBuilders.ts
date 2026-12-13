import * as THREE from 'three';
import { withWaterLight } from '../shaders/cloudShadow';
import { withMaterialShimmer } from '../shaders/materialShimmer';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { createRng } from '../../utils/prng';
import {
  LAND_TO_WATER,
  PASTEL,
  StaticGeometryBatcher,
  addLampPost,
  dreamFxUniforms,
  mossRockMaterial,
  orbMaterial,
  pastelMaterial,
  pick,
  sharedLampMaterial,
  spillMaterial
} from './buildingBuilders';
import { addGardenCypress, groveMaterials } from './natureBuilder';
import { STAGGERED_BLOSSOMS, buildStaggeredBlossomTree } from './singleTrees';

// Liminal additions: places that feel familiar, empty and slightly wrong.
// Custom ShaderMaterials are added straight to the group (never batched).

const SIMPLE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const NOISE_GLSL = /* glsl */ `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
  }
`;

function shaderMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noAO = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// Poolcore-Becken (2×2): tiled pool with caustics, or eerily drained
// ---------------------------------------------------------------------------

const poolWaterMaterials = new Map<boolean, THREE.ShaderMaterial>();
export function poolWaterMaterial(park = false): THREE.ShaderMaterial {
  const cached = poolWaterMaterials.get(park);
  if (cached) return cached;
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow, uParkPool: { value: park ? 1 : 0 } },
    vertexShader: SIMPLE_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlow;
      uniform float uParkPool;
      varying vec2 vUv;
      ${NOISE_GLSL}
      float caustic(vec2 p, float t) {
        vec2 q = p + vec2(vn(p * 0.8 + t * 0.15), vn(p * 0.8 - t * 0.12)) * 1.6;
        float v = sin(q.x * 3.1 + t) + sin(q.y * 2.7 - t * 1.3) + sin((q.x + q.y) * 2.3 + t * 0.7);
        return pow(1.0 - abs(v) / 3.0, 7.0);
      }
      void main() {
        vec2 p = vUv * 9.0;
        // Tiles seen through the water, gently refracted
        vec2 tp = p + vec2(sin(p.y * 1.7 + uTime * 0.9), cos(p.x * 1.5 + uTime * 0.8)) * 0.05;
        vec2 f = fract(tp);
        float grout = 1.0 - smoothstep(0.03, 0.07, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
        vec3 col = mix(vec3(0.36, 0.78, 0.84), vec3(0.22, 0.55, 0.66), grout * 0.7);
        // Deeper in the middle
        float d = length(vUv - 0.5);
        col *= mix(0.85, 1.05, smoothstep(0.45, 0.1, d));
        col += vec3(0.75, 0.98, 1.0) * caustic(p * 0.7, uTime * 0.8) * 0.45;
        // Underwater lamps switch on at dusk and make the pool glow from within
        float lamps = exp(-pow(length((vUv - vec2(0.5, 0.18)) * vec2(1.6, 3.0)), 2.0) * 3.0);
        col *= mix(vec3(1.0), vec3(0.31, 0.53, 0.87), uParkPool);
        col += vec3(0.4, 1.1, 1.3) * (0.35 + lamps * 1.4) * uGlow * mix(1.0, 0.22, uParkPool);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  poolWaterMaterials.set(park, material);
  return material;
}

let chromeMat: THREE.MeshStandardMaterial | undefined;
export function chromeMaterial(): THREE.MeshStandardMaterial {
  return chromeMat ??= withMaterialShimmer(new THREE.MeshStandardMaterial({
    color: 0xe3e8f2, metalness: 0.85, roughness: 0.22
  }), 'metal');
}

let tileMat: THREE.MeshStandardMaterial | undefined;
export function poolTileMaterial(): THREE.MeshStandardMaterial {
  if (tileMat) return tileMat;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grout = x % 16 < 1 || y % 16 < 1;
      const v = grout ? 170 : 236 + ((x * 7 + y * 13) % 5);
      const i = (y * size + x) * 4;
      data[i] = grout ? v - 10 : v - 14; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tileMat = withMaterialShimmer(withWaterLight(new THREE.MeshStandardMaterial({
    map: tex, color: 0xdff4f2, roughness: 0.35
  })), 'tile');
}

export function buildDreamPoolMesh(seed: number): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const tiles = poolTileMaterial();
  const coping = pastelMaterial(pick(rng, [PASTEL.cream, PASTEL.mint, PASTEL.pink]));
  const drained = rng() < 0.25;

  const outer = 1.84, inner = 1.42, rimH = 0.22;
  // Raised tiled basin: walls, coping cap and floor
  const side = (outer - inner) / 2;
  for (const s of [-1, 1]) {
    batch.add(tiles, new THREE.BoxGeometry(outer, rimH, side), { pos: [0, rimH / 2, s * (inner / 2 + side / 2)], uvScale: 2.2 });
    batch.add(tiles, new THREE.BoxGeometry(side, rimH, inner), { pos: [s * (inner / 2 + side / 2), rimH / 2, 0], uvScale: 2.2 });
    batch.add(coping, new THREE.BoxGeometry(outer + 0.02, 0.035, side + 0.02), { pos: [0, rimH + 0.017, s * (inner / 2 + side / 2)] });
    batch.add(coping, new THREE.BoxGeometry(side + 0.02, 0.035, inner), { pos: [s * (inner / 2 + side / 2), rimH + 0.017, 0] });
  }
  batch.add(tiles, new THREE.BoxGeometry(inner, 0.03, inner), { pos: [0, 0.015, 0], uvScale: 2.2 });

  // Chrome ladder hooked over the north edge
  const lx = (rng() - 0.5) * 0.8;
  const top = rimH + 0.035;
  for (const dx of [-0.08, 0.08]) {
    batch.add(chromeMaterial(), new THREE.TorusGeometry(0.08, 0.012, 6, 12, Math.PI), {
      pos: [lx + dx, top, -inner / 2 - side / 2 + 0.08], rot: [0, Math.PI / 2, 0]
    });
    batch.add(chromeMaterial(), new THREE.CylinderGeometry(0.012, 0.012, top - 0.03, 6), {
      pos: [lx + dx, 0.03 + (top - 0.03) / 2, -inner / 2 + 0.08]
    });
  }
  for (const y of [0.08, 0.15]) {
    batch.add(chromeMaterial(), new THREE.CylinderGeometry(0.009, 0.009, 0.16, 6), {
      pos: [lx, y, -inner / 2 + 0.08], rot: [0, 0, Math.PI / 2]
    });
  }
  // Diving board or a lone parasol
  if (rng() < 0.5) {
    batch.add(coping, new THREE.BoxGeometry(0.16, 0.1, 0.16), { pos: [-0.5, top + 0.05, inner / 2 + side / 2] });
    batch.add(pastelMaterial(PASTEL.cream), new THREE.BoxGeometry(0.14, 0.025, 0.5), { pos: [-0.5, top + 0.11, inner / 2 - 0.12] });
  } else {
    const px = outer / 2 - side / 2, pz = outer / 2 - side / 2;
    batch.add(pastelMaterial(PASTEL.cream), new THREE.CylinderGeometry(0.012, 0.012, 0.7, 6), { pos: [px, top + 0.35, pz] });
    batch.add(pastelMaterial(pick(rng, [PASTEL.pink, PASTEL.mustard, PASTEL.mint])), new THREE.ConeGeometry(0.32, 0.12, 10, 1, true), {
      pos: [px, top + 0.72, pz]
    });
  }
  batch.flushInto(group);

  if (drained) {
    // Drained pool: a single forgotten orb rests on the tiles, and a drain grate.
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), orbMaterial(0x9fe8ff));
    orb.position.set(0.25, 0.15, 0.2);
    group.add(orb);
    const grate = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), chromeMaterial());
    grate.rotation.x = -Math.PI / 2;
    grate.position.set(0, 0.032, 0);
    group.add(grate);
  } else {
    const water = shaderMesh(new THREE.PlaneGeometry(inner, inner), poolWaterMaterial());
    water.userData.waterSurface = true;
    water.rotation.x = -Math.PI / 2;
    water.position.y = rimH - 0.04;
    group.add(water);
    // Soap bubbles rise from the water surface
    group.userData.bubbleEmitter = new THREE.Vector3(0, rimH - 0.04, 0);
  }

  group.userData.nightLightOffset = new THREE.Vector3(0, 0.4, 0);
  group.userData.nightLightColor = 0x7fe8ff;
  group.userData.nightLightPriority = drained ? 1 : 2;
  return group;
}

// ---------------------------------------------------------------------------
// Treppe ins Nirgendwo (1×1, two levels): a spiral stair leading to nothing
// ---------------------------------------------------------------------------

export function buildStairTowerMesh(seed: number, level = 1): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const stone = pastelMaterial(pick(rng, [PASTEL.cream, PASTEL.lilac, PASTEL.pink, PASTEL.peach]));
  const accent = pastelMaterial(pick(rng, [PASTEL.coral, PASTEL.mint, PASTEL.mustard]));
  const height = level >= 2 ? 2.3 : 1.45;

  batch.add(accent, new THREE.CylinderGeometry(0.36, 0.4, 0.08, 24), { pos: [0, 0.04, 0] });
  batch.add(stone, new THREE.CylinderGeometry(0.065, 0.075, height, 12), { pos: [0, height / 2, 0] });

  const stepRise = 0.085;
  const count = Math.floor((height - 0.1) / stepRise);
  const dir = rng() < 0.5 ? 1 : -1;
  const start = rng() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const a = start + dir * i * 0.42;
    const step = new THREE.BoxGeometry(0.27, 0.035, 0.12);
    step.translate(0.19, 0, 0);
    batch.add(stone, step, { pos: [0, 0.1 + i * stepRise, 0], rot: [0, a, 0] });
    // Thin balusters on every second step
    if (i % 2 === 0) {
      batch.add(accent, new THREE.CylinderGeometry(0.008, 0.008, 0.2, 5), {
        pos: [Math.cos(a) * 0.31, 0.2 + i * stepRise, -Math.sin(a) * 0.31]
      });
    }
  }
  // The landing at the top – and then nothing.
  const topY = 0.1 + count * stepRise;
  batch.add(stone, new THREE.CylinderGeometry(0.22, 0.22, 0.04, 20), { pos: [0, topY, 0] });
  if (rng() < 0.5) {
    // A door frame up in the air
    batch.add(accent, new THREE.BoxGeometry(0.04, 0.48, 0.05), { pos: [-0.14, topY + 0.26, 0] });
    batch.add(accent, new THREE.BoxGeometry(0.04, 0.48, 0.05), { pos: [0.14, topY + 0.26, 0] });
    batch.add(accent, new THREE.BoxGeometry(0.33, 0.04, 0.06), { pos: [0, topY + 0.5, 0] });
  } else {
    addLampPost(batch, 0.12, -0.05, 0.32, topY);
  }
  batch.flushInto(group);

  group.userData.nightLightOffset = new THREE.Vector3(0, topY + 0.35, 0);
  group.userData.nightLightColor = 0xffc08a;
  group.userData.nightLightPriority = 1;
  return group;
}

// ---------------------------------------------------------------------------
// Versunkene Perle (2×2): a giant thin-film pearl half sunk into the moss
// ---------------------------------------------------------------------------

// The "Original" pearl; keep these when the A/B toggle is retired.
const ORIGINAL_PEARL_COLOR = 0xefe8f3;
/** Film strength: base + pow(rim, 1.6) * (rim + rimPerGlow * uGlow). */
const ORIGINAL_PEARL_FILM = { base: 0.12, rim: 0.55, rimPerGlow: 0.6 };

let pearlMat: THREE.MeshStandardMaterial | undefined;
function pearlMaterial(): THREE.MeshStandardMaterial {
  if (pearlMat) return pearlMat;
  const mat = new THREE.MeshStandardMaterial({ color: ORIGINAL_PEARL_COLOR, roughness: 0.22, metalness: 0.05 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = dreamFxUniforms.uTime;
    shader.uniforms.uGlow = dreamFxUniforms.uGlow;
    shader.uniforms.uSurreal = dreamFxUniforms.uSurreal;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform float uGlow;
        uniform float uSurreal;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Soap-bubble thin film: hue shifts with view angle and slowly drifts over time.
        vec3 viewDirP = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
        float facing = clamp(abs(dot(normal, viewDirP)), 0.0, 1.0);
        float rim = 1.0 - facing;
        vec3 film = 0.5 + 0.5 * cos(6.2831 * (rim * 1.4 + facing * 0.35 + uTime * 0.025 + vec3(0.0, 0.33, 0.67)));
        vec3 filmLight = film * (${ORIGINAL_PEARL_FILM.base.toFixed(2)} + pow(rim, 1.6) * (${ORIGINAL_PEARL_FILM.rim.toFixed(2)} + ${ORIGINAL_PEARL_FILM.rimPerGlow.toFixed(2)} * uGlow));
        // Surreal-Test: rosé by day, champagne-rosé at night, and a much softer film
        if (uSurreal > 0.5) {
          float shine = smoothstep(0.12, 0.6, uGlow);
          diffuseColor.rgb *= mix(vec3(0.74, 0.58, 0.54), vec3(0.92, 0.80, 0.78), shine);
          filmLight = mix(filmLight, filmLight * vec3(1.0, 0.72, 0.62), 0.7) * mix(0.35, 0.65, shine);
        }
        totalEmissiveRadiance += filmLight;`);
  };
  mat.customProgramCacheKey = () => 'dream-pearl-film-v2';
  return pearlMat = mat;
}

export function buildPearlSphereMesh(seed: number): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const radius = 0.78 + rng() * 0.12;
  const sink = 0.25 + rng() * 0.2;

  const pearl = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), pearlMaterial());
  pearl.position.set((rng() - 0.5) * 0.15, radius - sink - radius * 0.45, (rng() - 0.5) * 0.15);
  pearl.castShadow = true;
  pearl.receiveShadow = true;
  group.add(pearl);

  // Torn-up moss and stones where it landed
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rng() * 0.4;
    const r = radius * 0.78 + rng() * 0.2;
    batch.add(mossRockMaterial(), new THREE.DodecahedronGeometry(0.1 + rng() * 0.09, 0), {
      pos: [Math.cos(a) * r, 0.03, Math.sin(a) * r], rot: [rng() * 3, rng() * 3, rng() * 3], scale: [1.4, 0.6, 1.1]
    });
  }
  const turf = groveMaterials().foliage[2];
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2;
    batch.add(turf, new THREE.IcosahedronGeometry(0.08 + rng() * 0.05, 0), {
      pos: [Math.cos(a) * (radius + 0.05), 0.04, Math.sin(a) * (radius + 0.05)], scale: [1.4, 0.7, 1.4]
    });
  }
  batch.flushInto(group);

  group.userData.nightLightOffset = new THREE.Vector3(0, radius * 0.7, 0);
  group.userData.nightLightColor = 0xd8c0ff;
  group.userData.nightLightPriority = 1;
  return group;
}

// ---------------------------------------------------------------------------
// Wassersäule (1×1 water): water rising upward through a glass tube
// ---------------------------------------------------------------------------

let risingMat: THREE.ShaderMaterial | undefined;
function risingWaterMaterial(): THREE.ShaderMaterial {
  return risingMat ??= new THREE.ShaderMaterial({
    uniforms: { uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow },
    vertexShader: SIMPLE_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlow;
      varying vec2 vUv;
      ${NOISE_GLSL}
      void main() {
        // vUv.y runs bottom → top; the pattern travels upward.
        float a = vn(vec2(vUv.x * 10.0, vUv.y * 5.0 - uTime * 1.4));
        float b = vn(vec2(vUv.x * 22.0 + 3.0, vUv.y * 11.0 - uTime * 2.3));
        float streak = smoothstep(0.45, 0.9, a * 0.6 + b * 0.4);
        vec3 col = mix(vec3(0.18, 0.5, 0.6), vec3(0.85, 0.97, 1.0), streak);
        col *= 0.95 + uGlow * 0.9;
        float alpha = (0.5 + 0.4 * streak) * smoothstep(1.0, 0.9, vUv.y) * smoothstep(0.0, 0.06, vUv.y);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
}

let glassMat: THREE.MeshStandardMaterial | undefined;
function glassMaterial(): THREE.MeshStandardMaterial {
  return glassMat ??= new THREE.MeshStandardMaterial({
    color: 0xe8f4ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.18, depthWrite: false
  });
}

export function buildWaterColumnMesh(seed: number): THREE.Group {
  return waterColumn(seed, true);
}

/** The water column without the cloud on top: the tube ends in a trim collar. */
export function buildPlainWaterColumn(seed: number): THREE.Group {
  return waterColumn(seed, false);
}

function waterColumn(seed: number, withCloud: boolean): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const height = 2.4 + rng() * 0.9;
  const trim = pastelMaterial(pick(rng, [PASTEL.cream, PASTEL.lilac, PASTEL.pink]));

  // Bronze-pastel rings holding the glass, a collar at the waterline
  batch.add(trim, new THREE.CylinderGeometry(0.26, 0.3, 0.1, 20), { pos: [0, 0.02, 0] });
  for (let y = 0.6; y < height - 0.2; y += 0.7) {
    batch.add(trim, new THREE.TorusGeometry(0.17, 0.022, 8, 20), { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
  }
  if (withCloud) {
    // A small cloud the water vanishes into
    const cloud = pastelMaterial(PASTEL.cream);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      batch.add(cloud, new THREE.IcosahedronGeometry(0.16 + rng() * 0.08, 1), {
        pos: [Math.cos(a) * 0.17, height + 0.05 + rng() * 0.08, Math.sin(a) * 0.17]
      });
    }
    batch.add(cloud, new THREE.IcosahedronGeometry(0.22, 1), { pos: [0, height + 0.16, 0] });
  } else {
    // A trim collar closes the top of the glass instead
    batch.add(trim, new THREE.CylinderGeometry(0.2, 0.19, 0.07, 20, 1, true), { pos: [0, height - 0.05, 0] });
    batch.add(trim, new THREE.TorusGeometry(0.195, 0.022, 8, 24), { pos: [0, height - 0.015, 0], rot: [Math.PI / 2, 0, 0] });
  }
  batch.flushInto(group);

  const flow = shaderMesh(new THREE.CylinderGeometry(0.13, 0.13, height, 20, 1, true), risingWaterMaterial());
  flow.position.y = height / 2;
  flow.renderOrder = 3;
  group.add(flow);
  const glass = shaderMesh(new THREE.CylinderGeometry(0.16, 0.16, height - 0.1, 20, 1, true), glassMaterial());
  glass.position.y = (height - 0.1) / 2 + 0.05;
  glass.renderOrder = 4;
  group.add(glass);
  // Ring of light where the water is drawn upward
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 32), spillMaterial());
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  ring.userData.noAO = true;
  group.add(ring);

  group.userData.nightLightOffset = new THREE.Vector3(0, height * 0.6, 0);
  group.userData.nightLightColor = 0x8fe8ff;
  group.userData.nightLightPriority = 2;
  return group;
}

// ---------------------------------------------------------------------------
// Schwebefels (1×1, land & water): a slowly bobbing rock islet with a cypress
// ---------------------------------------------------------------------------

export function buildFloatingRockMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const floater = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const onWater = Boolean(adjacency?.onWater);
  const r = 0.3 + rng() * 0.1;

  // Inverted crag with a mossy top
  batch.add(mossRockMaterial(), new THREE.ConeGeometry(r, 0.7 + rng() * 0.3, 6, 1), { pos: [0, -0.32, 0], rot: [Math.PI, rng() * 3, 0] });
  batch.add(mossRockMaterial(), new THREE.DodecahedronGeometry(r * 0.6, 0), {
    pos: [r * 0.35, -0.2, -r * 0.2], rot: [rng() * 3, rng() * 3, 0], scale: [1, 0.7, 1]
  });
  const turf = groveMaterials().foliage[2];
  batch.add(turf, new THREE.CylinderGeometry(r * 1.02, r * 0.95, 0.07, 6), { pos: [0, 0.02, 0] });
  // Dangling roots
  for (let i = 0; i < 3; i++) {
    const a = rng() * Math.PI * 2;
    batch.add(groveMaterials().trunk, new THREE.ConeGeometry(0.015, 0.3, 4), {
      pos: [Math.cos(a) * r * 0.6, -0.25, Math.sin(a) * r * 0.6], rot: [Math.PI, 0, (rng() - 0.5) * 0.4]
    });
  }
  const treeHeight = 0.55 + rng() * 0.25, tint = Math.floor(rng() * 4);
  addGardenCypress(floater, treeHeight, 0.1, [(rng() - 0.5) * 0.12, 0.05, (rng() - 0.5) * 0.12], tint);
  if (rng() < 0.5) {
    batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.035, 8, 6), { pos: [-r * 0.6, 0.1, r * 0.4] });
  }
  batch.flushInto(floater);

  floater.position.y = (onWater ? LAND_TO_WATER + 0.9 : 1.0) + rng() * 0.4;
  floater.rotation.y = rng() * Math.PI * 2;
  floater.userData.isHovering = true;
  floater.userData.baseY = floater.position.y;
  floater.userData.orbPhase = rng() * Math.PI * 2;
  group.add(floater);
  return group;
}

// ---------------------------------------------------------------------------
// Blütenbaum (1×1): pastel blossom crowns that sway and sparkle at night
// ---------------------------------------------------------------------------

const BLOSSOM_COLORS = [0xf7b9cf, 0xdcc6f2, 0xffcdb8, 0xfbe9f2, 0xf5a9c4];
const blossomMats = new Map<number, THREE.MeshStandardMaterial>();
function blossomMaterial(color: number): THREE.MeshStandardMaterial {
  let mat = blossomMats.get(color);
  if (mat) return mat;
  mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = dreamFxUniforms.uTime;
    shader.uniforms.uGlow = dreamFxUniforms.uGlow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        varying vec3 vBlossomPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBlossomPos = position;
        #ifdef USE_BATCHING
          mat4 treePose = modelMatrix * batchingMatrix;
        #else
          mat4 treePose = modelMatrix;
        #endif
        float phase = treePose[3][0] * 1.7 + treePose[3][2] * 1.3;
        float sway = max(position.y - 0.35, 0.0);
        transformed.x += sin(uTime * 1.1 + phase) * 0.035 * sway;
        transformed.z += cos(uTime * 0.9 + phase) * 0.025 * sway;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform float uGlow;
        varying vec3 vBlossomPos;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Individual flowers light up like tiny lanterns after dusk.
        vec3 cell = floor(vBlossomPos * 22.0);
        float r = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float twinkle = 0.6 + 0.4 * sin(uTime * (1.0 + r * 2.0) + r * 40.0);
        totalEmissiveRadiance += diffuseColor.rgb * step(0.86, r) * twinkle * smoothstep(0.35, 0.9, uGlow) * 2.2;`);
  };
  mat.customProgramCacheKey = () => 'dream-blossom-v2';
  blossomMats.set(color, mat);
  return mat;
}

/** Looks a click cycles through: every crown colour, then the staggered crowns. */
export const BLOSSOM_FORMS = BLOSSOM_COLORS.length + STAGGERED_BLOSSOMS;

/**
 * Form 0 is the tree exactly as it grew from its seed. The further forms of the
 * classic crown take the following seeds (new shape) and the following colours;
 * the last ones are the staggered crowns from singleTrees.ts.
 */
export function buildBlossomTreeMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const form = (adjacency?.treeForm ?? 0) % BLOSSOM_FORMS;
  if (form >= BLOSSOM_COLORS.length) return buildStaggeredBlossomTree(form - BLOSSOM_COLORS.length);
  const rng = createRng(seed + form);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const bark = pastelMaterial(0x8c707c);
  const drawn = pick(rng, BLOSSOM_COLORS);
  const color = form === 0 ? drawn
    : BLOSSOM_COLORS[(BLOSSOM_COLORS.indexOf(pick(createRng(seed), BLOSSOM_COLORS)) + form) % BLOSSOM_COLORS.length];

  // Slender, slightly crooked trunk in three segments
  let x = (rng() - 0.5) * 0.1, z = (rng() - 0.5) * 0.1, y = 0;
  const lean = rng() * Math.PI * 2;
  for (let i = 0; i < 3; i++) {
    const len = 0.28 - i * 0.04;
    const tilt = 0.12 + i * 0.1;
    const dx = Math.cos(lean) * Math.sin(tilt) * len, dz = Math.sin(lean) * Math.sin(tilt) * len;
    const dy = Math.cos(tilt) * len;
    batch.add(bark, new THREE.CylinderGeometry(0.035 - i * 0.008, 0.045 - i * 0.008, len, 6), {
      pos: [x + dx / 2, y + dy / 2, z + dz / 2], rot: [Math.sin(lean) * tilt, 0, -Math.cos(lean) * tilt]
    });
    x += dx; y += dy; z += dz;
  }
  // Fallen petals on the meadow
  const petals = pastelMaterial(color);
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2, d = 0.12 + rng() * 0.3;
    batch.add(petals, new THREE.CylinderGeometry(0.025, 0.025, 0.006, 6), { pos: [Math.cos(a) * d, 0.004, Math.sin(a) * d] });
  }
  batch.flushInto(group);

  const parts: THREE.BufferGeometry[] = [];
  const blobs = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < blobs; i++) {
    const a = (i / blobs) * Math.PI * 2 + rng();
    const d = i === 0 ? 0 : 0.14 + rng() * 0.08;
    const g = new THREE.IcosahedronGeometry(0.16 + rng() * 0.1, 1);
    g.translate(x + Math.cos(a) * d, y + 0.08 + rng() * 0.14 - (i === 0 ? -0.06 : 0), z + Math.sin(a) * d);
    parts.push(g);
  }
  const crown = new THREE.Mesh(mergeGeometries(parts, false)!, blossomMaterial(color));
  crown.castShadow = true;
  crown.receiveShadow = true;
  // One draw call per colour, however many blossom trees stand in a row
  crown.userData.batchStatic = true;
  group.add(crown);
  // Drifting petals fall from here (collected by the AmbientMotion system)
  group.userData.petalEmitter = new THREE.Vector3(x, y + 0.12, z);
  return group;
}

// ---------------------------------------------------------------------------
// Leuchtautomat (1×1): a humming vending machine nobody uses
// ---------------------------------------------------------------------------

const vendingMats: THREE.ShaderMaterial[] = [];
function vendingFrontMaterial(variant: number): THREE.ShaderMaterial {
  return vendingMats[variant] ??= new THREE.ShaderMaterial({
    uniforms: { uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow, uSeed: { value: variant * 7.31 + 1.7 } },
    vertexShader: SIMPLE_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlow;
      uniform float uSeed;
      varying vec2 vUv;
      ${NOISE_GLSL}
      void main() {
        vec2 uv = vUv;
        vec3 col = vec3(0.06, 0.06, 0.1);
        float lit = mix(0.9, 1.7, uGlow);
        if (uv.y > 0.8) {
          // Neon header in a script nobody can read, flickering now and then
          vec2 cell = floor(vec2(uv.x * 16.0, (uv.y - 0.8) * 25.0));
          float glyph = step(0.42, h21(cell + uSeed)) * step(0.1, fract(uv.x * 16.0)) * step(0.15, fract((uv.y - 0.8) * 25.0));
          vec3 neon = mix(vec3(1.0, 0.35, 0.72), vec3(0.4, 0.92, 1.0), step(0.5, h21(vec2(uSeed, 3.0))));
          float burst = step(0.92, fract(sin(floor(uTime * 9.0) + uSeed) * 43758.5));
          float flick = 1.0 - burst * step(0.6, sin(uTime * 0.37 + uSeed));
          float inside = step(0.06, uv.x) * step(uv.x, 0.94) * step(0.83, uv.y) * step(uv.y, 0.97);
          col = mix(col, neon * 2.0, glyph * inside * flick);
          col += neon * 0.15 * inside * flick;
        } else if (uv.y > 0.32) {
          // Rows of bottles behind glass, backlit
          vec2 c = vec2(uv.x * 4.0, (uv.y - 0.32) / 0.48 * 3.0);
          vec2 f = fract(c), id = floor(c);
          float bottle = step(abs(f.x - 0.5), 0.16) * step(0.12, f.y) * step(f.y, 0.78)
            + step(abs(f.x - 0.5), 0.06) * step(0.78, f.y) * step(f.y, 0.9);
          vec3 bc = 0.55 + 0.45 * cos(6.2831 * (h21(id + uSeed) + vec3(0.0, 0.33, 0.67)));
          vec3 back = vec3(0.82, 0.92, 1.0);
          col = mix(back, bc, clamp(bottle, 0.0, 1.0));
          col *= 1.0 - step(f.y, 0.06) * 0.6;
          col *= step(0.05, uv.x) * step(uv.x, 0.95);
        } else {
          // Coin slot, buttons and the dark flap
          col = vec3(0.12, 0.12, 0.18);
          vec2 b = vec2(uv.x * 8.0, uv.y * 12.0);
          float btn = step(length(fract(b) - 0.5), 0.25) * step(0.8, uv.x) * step(0.16, uv.y);
          col += vec3(1.0, 0.6, 0.4) * btn * 1.4;
          float flap = step(0.15, uv.x) * step(uv.x, 0.7) * step(0.06, uv.y) * step(uv.y, 0.18);
          col = mix(col, vec3(0.02), flap);
        }
        gl_FragColor = vec4(col * lit, 1.0);
      }
    `
  });
}

export function buildVendingMachineMesh(seed: number): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const twin = rng() < 0.35;
  const machines = twin ? [-0.22, 0.22] : [0];
  const w = 0.38, h = 0.78, d = 0.3;

  for (const mx of machines) {
    const body = pastelMaterial(pick(rng, [PASTEL.mint, PASTEL.pink, PASTEL.lilac, PASTEL.cream, PASTEL.coral]));
    batch.add(body, new THREE.BoxGeometry(w, h, d), { pos: [mx, h / 2 + 0.03, 0] });
    batch.add(body, new THREE.BoxGeometry(w + 0.03, 0.04, d + 0.03), { pos: [mx, h + 0.05, 0] });
    const front = shaderMesh(new THREE.PlaneGeometry(w - 0.05, h - 0.06), vendingFrontMaterial(Math.floor(rng() * 4)));
    front.position.set(mx, h / 2 + 0.03, d / 2 + 0.002);
    group.add(front);
  }
  batch.add(pavingMaterialPlate(), new THREE.BoxGeometry(twin ? 0.95 : 0.55, 0.03, 0.55), { pos: [0, 0.015, 0.08] });
  batch.flushInto(group);

  // Cold glow pooling on the ground in front
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(twin ? 1.0 : 0.7, 0.7), spillMaterial());
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(0, 0.035, 0.42);
  spill.userData.noAO = true;
  group.add(spill);

  group.userData.nightLightOffset = new THREE.Vector3(0, 0.5, 0.35);
  group.userData.nightLightColor = 0xbfe8ff;
  group.userData.nightLightPriority = 1;
  return group;
}

let plateMat: THREE.MeshStandardMaterial | undefined;
function pavingMaterialPlate(): THREE.MeshStandardMaterial {
  return plateMat ??= new THREE.MeshStandardMaterial({ color: 0xc9c2d6, roughness: 0.8 });
}

// ---------------------------------------------------------------------------
// Telefonzelle (1×1): an old booth whose receiver was left hanging off the hook
// ---------------------------------------------------------------------------

const boothGlowMats = new Map<number, THREE.MeshStandardMaterial>();
/** Ivory panes that only wake after dusk, driven by the shared glow uniform. */
function boothGlowMaterial(strength: number): THREE.MeshStandardMaterial {
  let mat = boothGlowMats.get(strength);
  if (mat) return mat;
  mat = new THREE.MeshStandardMaterial({ color: 0xf6ecdd, emissive: 0xffd9a8, emissiveIntensity: strength, roughness: 0.5 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = dreamFxUniforms.uGlow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uGlow;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance *= smoothstep(0.3, 0.95, uGlow);`);
  };
  mat.customProgramCacheKey = () => 'dream-booth-glow-v1';
  boothGlowMats.set(strength, mat);
  return mat;
}

const BOOTH_SCALE = 0.72;

export function buildPhoneBoothMesh(seed: number): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const body = pastelMaterial(pick(rng, [PASTEL.pink, PASTEL.mint]));
  const dark = pastelMaterial(0x5b4a66);
  const cream = pastelMaterial(PASTEL.cream);
  const side = rng() < 0.5 ? -1 : 1; // which side of the phone the receiver fell to
  const half = 0.195; // centre line of the walls

  batch.add(pavingMaterialPlate(), new THREE.BoxGeometry(0.56, 0.03, 0.56), { pos: [0, 0.015, 0] });
  batch.add(body, new THREE.BoxGeometry(0.44, 0.04, 0.44), { pos: [0, 0.05, 0] });
  for (const x of [-half, half]) {
    for (const z of [-half, half]) {
      batch.add(body, new THREE.BoxGeometry(0.036, 0.8, 0.036), { pos: [x, 0.47, z] });
    }
  }

  // Walls: front (door), right, back, left. Local +z of each wall faces outward.
  const panes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    const wall = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, depth = half) => {
      geo.translate(x, y, depth);
      batch.add(mat, geo, { rot: [0, a, 0] });
    };
    const back = i === 2;
    // The phone hangs on a taller solid back wall
    const sill = back ? 0.62 : 0.24;
    wall(new THREE.BoxGeometry(0.36, sill - 0.07, 0.018), body, 0, (sill + 0.07) / 2);
    for (const y of back ? [0.77] : [0.56, 0.77]) wall(new THREE.BoxGeometry(0.36, 0.012, 0.014), body, 0, y);
    // The door keeps its middle clear so the receiver stays in view
    for (const x of i === 0 ? [-0.14, 0.14] : [0]) {
      wall(new THREE.BoxGeometry(0.012, 0.86 - sill, 0.014), body, x, (0.86 + sill) / 2);
    }
    if (i === 0) wall(new THREE.BoxGeometry(0.018, 0.09, 0.016), chromeMaterial(), 0.115, 0.46, half + 0.016);
    const pane = new THREE.PlaneGeometry(0.36, 0.86 - sill);
    pane.translate(0, (0.86 + sill) / 2, half);
    pane.rotateY(a);
    panes.push(pane);
  }

  // Roof with the little four-sided sign: no word, only a glyph
  batch.add(body, new THREE.BoxGeometry(0.46, 0.06, 0.46), { pos: [0, 0.89, 0] });
  batch.add(body, new THREE.BoxGeometry(0.38, 0.035, 0.38), { pos: [0, 0.937, 0] });
  batch.add(boothGlowMaterial(1.5), new THREE.BoxGeometry(0.14, 0.095, 0.14), { pos: [0, 1.0, 0] });
  batch.add(body, new THREE.BoxGeometry(0.17, 0.022, 0.17), { pos: [0, 1.058, 0] });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    const ring = new THREE.TorusGeometry(0.022, 0.006, 5, 12);
    ring.translate(0, 1.011, 0.071);
    batch.add(dark, ring, { rot: [0, a, 0] });
    const dot = new THREE.BoxGeometry(0.013, 0.013, 0.006);
    dot.translate(0, 0.969, 0.071);
    batch.add(dark, dot, { rot: [0, a, 0] });
  }
  // Ceiling lamp, and a faintly lit board behind the phone
  batch.add(boothGlowMaterial(1.5), new THREE.CylinderGeometry(0.07, 0.07, 0.014, 12), { pos: [0, 0.853, 0] });
  batch.add(boothGlowMaterial(0.55),new THREE.BoxGeometry(0.34, 0.51, 0.008), { pos: [0, 0.345, -half + 0.013] });

  // Shelf, telephone with its dial, and the empty hook
  batch.add(body, new THREE.BoxGeometry(0.24, 0.018, 0.1), { pos: [0, 0.43, -0.128] });
  batch.add(dark, new THREE.BoxGeometry(0.13, 0.11, 0.07), { pos: [0, 0.494, -0.14] });
  batch.add(cream, new THREE.CylinderGeometry(0.033, 0.033, 0.01, 12), { pos: [0, 0.49, -0.102], rot: [Math.PI / 2, 0, 0] });
  batch.add(dark, new THREE.CylinderGeometry(0.012, 0.012, 0.008, 8), { pos: [0, 0.49, -0.095], rot: [Math.PI / 2, 0, 0] });
  for (const x of [-0.042, 0.042]) {
    batch.add(chromeMaterial(), new THREE.BoxGeometry(0.016, 0.028, 0.04), { pos: [x, 0.562, -0.14] });
  }

  // The receiver dangles below the shelf, turned a little by a draught that isn't there
  const rx = side * (0.09 + rng() * 0.03), ry = 0.235, rz = -0.06;
  const tilt = (rng() - 0.5) * 0.5, turn = (rng() - 0.5) * 1.2;
  const handset = [new THREE.CylinderGeometry(0.015, 0.015, 0.12, 6)];
  for (const end of [-1, 1]) {
    const cup = new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10);
    cup.rotateX(Math.PI / 2);
    cup.translate(0, end * 0.058, 0.014);
    handset.push(cup);
  }
  for (const part of handset) batch.add(dark, part, { pos: [rx, ry, rz], rot: [0, turn, tilt] });

  // Coiled cord from the phone, over the shelf edge, down to the receiver
  const top = new THREE.Vector3(0, 0.083, 0).applyEuler(new THREE.Euler(0, turn, tilt)).add(new THREE.Vector3(rx, ry, rz));
  const run = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.064, 0.47, -0.135),
    new THREE.Vector3(side * 0.138, 0.455, -0.085),
    new THREE.Vector3(side * 0.13, 0.38, -0.062),
    top
  ]);
  const coil = run.getSpacedPoints(60).map((p, i) => {
    const wind = i < 2 || i > 58 ? 0 : 0.007;
    return p.add(new THREE.Vector3(Math.cos(i * 1.9) * wind, 0, Math.sin(i * 1.9) * wind));
  });
  batch.add(dark, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 120, 0.005, 4));
  // Modelled at full size, shown smaller so it stands about as tall as the vending machine
  const booth = new THREE.Group();
  booth.scale.setScalar(BOOTH_SCALE);
  group.add(booth);
  batch.flushInto(booth);

  const glass = shaderMesh(mergeGeometries(panes, false)!, glassMaterial());
  glass.renderOrder = 4;
  booth.add(glass);
  for (const pane of panes) pane.dispose();

  // Anchored just outside the door: inside, the point light would burn out the walls
  group.userData.nightLightOffset = new THREE.Vector3(0, 0.7 * BOOTH_SCALE, 0.45 * BOOTH_SCALE);
  group.userData.nightLightColor = 0xffd9a8;
  group.userData.nightLightPriority = 1;
  return group;
}

// ---------------------------------------------------------------------------
// Uhr ohne Zeiger (1×1): a slender street clock that has hour marks and nothing else
// ---------------------------------------------------------------------------

export function buildHandlessClockMesh(seed: number): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const body = pastelMaterial(pick(rng, [PASTEL.pink, PASTEL.mint, PASTEL.lilac]));
  const dark = pastelMaterial(0x5b4a66);
  const cream = pastelMaterial(PASTEL.cream);
  const headY = 1.14;

  // Paving disc and stepped foot
  batch.add(pavingMaterialPlate(), new THREE.CylinderGeometry(0.24, 0.25, 0.03, 24), { pos: [0, 0.015, 0] });
  batch.add(body, new THREE.CylinderGeometry(0.11, 0.13, 0.055, 12), { pos: [0, 0.057, 0] });
  batch.add(body, new THREE.CylinderGeometry(0.065, 0.085, 0.07, 12), { pos: [0, 0.12, 0] });

  // Slender post with two collars and a pair of curled braces under the head
  batch.add(body, new THREE.CylinderGeometry(0.025, 0.037, 0.81, 10), { pos: [0, 0.555, 0] });
  for (const y of [0.24, 0.88]) {
    batch.add(cream, new THREE.CylinderGeometry(0.044, 0.044, 0.028, 12), { pos: [0, y, 0] });
  }
  for (const side of [-1, 1]) {
    const brace = new THREE.TorusGeometry(0.1, 0.01, 5, 8, Math.PI / 2);
    brace.rotateZ(side > 0 ? -Math.PI / 2 : Math.PI);
    brace.translate(side * 0.025, 0.975, 0);
    batch.add(body, brace);
  }

  // Double-faced drum: the same empty dial looks both ways
  batch.add(body, new THREE.CylinderGeometry(0.2, 0.2, 0.11, 28), { pos: [0, headY, 0], rot: [Math.PI / 2, 0, 0] });
  for (let face = 0; face < 2; face++) {
    const turn: [number, number, number] = [0, face * Math.PI, 0];
    const dial = new THREE.CircleGeometry(0.17, 28);
    dial.translate(0, headY, 0.057);
    batch.add(boothGlowMaterial(0.5), dial, { rot: turn });
    const bezel = new THREE.TorusGeometry(0.176, 0.014, 6, 32);
    bezel.translate(0, headY, 0.056);
    batch.add(chromeMaterial(), bezel, { rot: turn });

    // Twelve hour marks, the quarters a little longer. No hands.
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      const quarter = i % 3 === 0;
      const length = quarter ? 0.038 : 0.022;
      const reach = 0.148 - length / 2;
      const mark = new THREE.BoxGeometry(quarter ? 0.016 : 0.01, length, 0.004);
      mark.rotateZ(-a);
      mark.translate(Math.sin(a) * reach, headY + Math.cos(a) * reach, 0.06);
      batch.add(dark, mark, { rot: turn });
    }
    // The bare spindle where hands would sit
    batch.add(dark, new THREE.SphereGeometry(0.009, 8, 6), { pos: [0, headY, face === 0 ? 0.059 : -0.059] });
  }

  // Little domed cap with a finial
  batch.add(cream, new THREE.CylinderGeometry(0.075, 0.075, 0.022, 16), { pos: [0, headY + 0.205, 0] });
  batch.add(body, new THREE.SphereGeometry(0.065, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), { pos: [0, headY + 0.215, 0] });
  batch.add(cream, new THREE.SphereGeometry(0.022, 10, 8), { pos: [0, headY + 0.295, 0] });
  batch.flushInto(group);

  // Anchored in front of the post, below the dial, so the light does not wash out the face
  group.userData.nightLightOffset = new THREE.Vector3(0, 0.7, 0.4);
  group.userData.nightLightColor = 0xffe4bd;
  group.userData.nightLightPriority = 1;
  return group;
}

// ---------------------------------------------------------------------------
// Holzsteg (1×1 water): weathered plank pier, sometimes with an empty rowboat
// ---------------------------------------------------------------------------

let woodMat: THREE.MeshStandardMaterial | undefined;
function woodMaterial(): THREE.MeshStandardMaterial {
  return woodMat ??= new THREE.MeshStandardMaterial({ color: 0x9c7d72, roughness: 0.92, flatShading: true });
}
let boatMat: THREE.MeshStandardMaterial | undefined;
function boatMaterial(): THREE.MeshStandardMaterial {
  return boatMat ??= new THREE.MeshStandardMaterial({ color: 0xf2e4ea, roughness: 0.7, side: THREE.DoubleSide });
}

export function buildWoodenPierMesh(seed: number): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const wood = woodMaterial();
  const deckY = 0.2;

  // Planks run across the deck, which spans local z
  for (let i = 0; i < 8; i++) {
    const z = -0.5 + 0.0625 + i * 0.125;
    batch.add(wood, new THREE.BoxGeometry(0.46 + (rng() - 0.5) * 0.04, 0.03, 0.11), {
      pos: [(rng() - 0.5) * 0.02, deckY, z], rot: [0, (rng() - 0.5) * 0.04, 0]
    });
  }
  for (const x of [-0.2, 0.2]) {
    batch.add(wood, new THREE.BoxGeometry(0.05, 0.04, 1.0), { pos: [x, deckY - 0.035, 0] });
    for (const z of [-0.4, 0.4]) {
      batch.add(wood, new THREE.CylinderGeometry(0.03, 0.035, 0.7, 6), { pos: [x, deckY - 0.3, z] });
    }
  }
  // Mooring post with a lantern
  const side = rng() < 0.5 ? -1 : 1;
  batch.add(wood, new THREE.CylinderGeometry(0.035, 0.04, 0.3, 6), { pos: [0.21 * side, deckY + 0.13, 0.4] });
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.04, 8, 6), { pos: [0.21 * side, deckY + 0.32, 0.4] });

  const withBoat = rng() < 0.55;
  if (withBoat) {
    batch.add(wood, new THREE.BoxGeometry(0.22, 0.015, 0.05), { pos: [0.45 * side, 0.02, 0.02] });
  }
  batch.flushInto(group);

  if (withBoat) {
    // Open half-shell hull floating beside the pier; nobody is coming back for it.
    const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), boatMaterial());
    hull.scale.set(0.14, 0.1, 0.34);
    hull.position.set(0.45 * side, 0.05, 0.02);
    hull.rotation.y = (rng() - 0.5) * 0.3;
    hull.castShadow = true;
    group.add(hull);
  }

  group.userData.nightLightOffset = new THREE.Vector3(0.21 * side, deckY + 0.35, 0.4);
  group.userData.nightLightColor = 0xffc08a;
  group.userData.nightLightPriority = 1;
  return group;
}

import * as THREE from 'three';
import type { Prisma } from '../Prisma';
import { colourFreeShaderHooks, WORLD_POS_VERTEX } from './cloudShadow';
import { PRISMA_KALEIDOSCOPE } from './prismaKaleidoscope';
import { ensurePrismaJoint, PRISMA_FUSION } from './prismaFusion';

// Keep walkable routes, vehicles, rides and trees completely still. Each marked
// owner includes its glazing, lights and roof details, even across storeys.
const architecture = new Set([
  'pastel_house', 'glass_hall', 'market_shop', 'pink_spire', 'monolith_arch',
  'dream_door', 'phone_booth', 'lantern_pavilion', 'dream_chapel', 'oculus_sanctuary',
  'rib_pyramid', 'pillar_rotunda', 'moon_observatory', 'stair_tower', 'poolrooms',
  'park_gate', 'park_entrance', 'park_snack', 'park_candyfloss'
]);

const breath = /* glsl */ `
  attribute float aPrismaBase;
  uniform float uPrismaBreath;
  uniform float uPrismaPhase;

  // One continuous field for adjacent walls. The same point receives the
  // same offset irrespective of its mesh, view or the orientation of its UVs.
  vec3 prismaOffset(vec3 p) {
    float height = max(0.0, p.y - aPrismaBase * 0.01);
    float wave = uPrismaPhase * 3.15 + dot(p.xz, vec2(0.33, -0.24));
    float swell = sin(wave + 0.36 * sin(wave - 0.85));
    float drift = uPrismaPhase * 2.1 + dot(p.xz, vec2(0.16, 0.24));
    vec3 stretch = vec3(0.012 * sin(drift), 0.064 * swell, 0.009 * cos(drift + 0.5));
    return mat3(viewMatrix) * (stretch * (height * uPrismaBreath));
  }
`;

// Flow through the existing plaster lighting, before specular and emissive
// highlights are combined. Sample the *rest* position so the glaze stays put
// on a breathing wall when seen from a moving camera or in the river.
const glaze = /* glsl */ `
  if (uPrismaBreath > 0.0 && vPrismaBase > 0.0) {
    vec3 p = vCloudWorld;
    float t = uPrismaPhase * 2.4;
    float fold = sin(dot(p, vec3(4.7, 2.1, -3.1)) + t)
               + 0.65 * sin(dot(p, vec3(-2.2, 5.2, 3.8)) - 0.75 * t);
    float ribbon = 0.5 + 0.5 * sin(dot(p, vec3(2.4, 8.6, 3.1)) + 2.2 * fold - 1.4 * t);
    float silk = smoothstep(0.52, 1.0, ribbon);
    vec3 eye = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
    float rim = 1.0 - clamp(abs(dot(normal, eye)), 0.0, 1.0);
    float strength = uPrismaBreath;
    vec3 lustre = mix(uPrismaPearl, uPrismaLight, 0.5 + 0.5 * sin(fold + t));
    totalDiffuse *= 1.0 + strength * (0.40 * (ribbon - 0.5) + 0.25 * (lustre - 0.5));
    vec3 nacre = mix(lustre, vec3(0.76, 0.90, 1.0), 0.18 + 0.36 * rim);
    totalSpecular += strength * silk * silk * nacre * (0.032 + (0.15 + 0.21 * rim) * diffuseColor.rgb);
  }
  if (uPrismaPattern > 0.0 && vPrismaBase > 0.0) {
    vec3 rest = vCloudWorld - vec3(0.0, vPrismaBase, 0.0);
    prismaKaleidoscope(rest, diffuseColor.rgb, totalDiffuse, totalSpecular);
  }
  if (uPrismaFusion > 0.0 && vPrismaBase > 0.0 && vPrismaProfile.x > 0.0) {
    prismaFusion(vCloudWorld, totalDiffuse, totalSpecular);
  }
`;

// Builders cache materials across map loads. Chain the existing light and
// window hooks only once and keep colour-only materials eligible for batching.
type Uniforms = Prisma['uniforms'];
const linked = new WeakMap<THREE.Material, Uniforms>();

export function bindPrismaMotion(material: THREE.Material, uniforms: Uniforms): void {
  const bound = linked.get(material);
  if (bound === uniforms) return;
  linked.set(material, uniforms);
  material.needsUpdate = true;
  if (bound) return;

  const previous = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  if (previous === THREE.Material.prototype.onBeforeCompile) colourFreeShaderHooks.add(material);
  material.customProgramCacheKey = () => `${cacheKey}|prisma-motion-v3`;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    const fx = linked.get(material)!;
    shader.uniforms.uPrismaPhase = fx.uPrismaPhase;
    shader.uniforms.uPrismaBreath = fx.uPrismaBreath;
    const project = '#include <project_vertex>';
    if (!shader.vertexShader.includes(project)) {
      // Handwritten portal and glass shaders already project their own vertices.
      shader.vertexShader = breath + shader.vertexShader.replace(/}\s*$/, /* glsl */ `
        if (uPrismaBreath > 0.0 && aPrismaBase > 1.0) {
          vec3 point = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position += projectionMatrix * vec4(prismaOffset(point), 0.0);
        }
      }`);
      return;
    }

    const glazed = shader.fragmentShader.includes('varying vec3 vCloudWorld;');
    const skin = glazed ? /* glsl */ `
      varying float vPrismaBase;
      varying vec3 vPrismaLocal;
      varying vec2 vPrismaProfile;
    ` : '';
    const joint = glazed ? 'attribute vec3 aPrismaJoint;\n' : '';
    shader.vertexShader = breath + skin + joint + shader.vertexShader.replace(project, /* glsl */ `
      ${project}
      ${glazed ? `
        vPrismaBase = aPrismaBase > 1.0 ? 0.01 * aPrismaBase : 0.0;
        vPrismaLocal = position - vec3(0.0, 0.01 * aPrismaJoint.x, 0.0);
        vPrismaProfile = vec2(0.01 * aPrismaJoint.y, aPrismaJoint.z);
      ` : ''}
      if (uPrismaBreath > 0.0 && aPrismaBase > 1.0) {
        ${WORLD_POS_VERTEX}
        mvPosition.xyz += prismaOffset(csWorld.xyz);
        gl_Position = projectionMatrix * mvPosition;
      }
    `);
    if (!glazed) return;
    shader.uniforms.uPrismaPattern = fx.uPrismaPattern;
    shader.uniforms.uPrismaFusion = fx.uPrismaFusion;
    shader.uniforms.uPrismaShade = fx.uPrismaShade;
    shader.uniforms.uPrismaPearl = fx.uPrismaPearl;
    shader.uniforms.uPrismaLight = fx.uPrismaLight;
    shader.fragmentShader = skin + /* glsl */ `
      uniform float uPrismaBreath, uPrismaPhase;
      uniform vec3 uPrismaPearl, uPrismaLight;
      ${PRISMA_KALEIDOSCOPE}
      ${PRISMA_FUSION}
    ` + shader.fragmentShader.replace('#include <transmission_fragment>', `${glaze}\n#include <transmission_fragment>`);
  };
}

export function preparePrismaBuilding(group: THREE.Group, type: string, uniforms: Uniforms): void {
  // One byte in hundredths of a world unit. Zero is reserved for stationary
  // geometry sharing a batch. All four terrace heights fit exactly (22…172).
  const base = architecture.has(type) ? Math.round(group.position.y * 100) : 0;
  group.traverse(part => {
    if (!(part instanceof THREE.Mesh)) return;
    const geometry: THREE.BufferGeometry = part.geometry;
    if (!geometry.attributes.position) return;
    const marker = geometry.getAttribute('aPrismaBase');
    if (!marker || marker.getX(0) !== base) {
      if (marker) part.geometry = geometry.clone();
      const data = new Uint8Array(geometry.attributes.position.count).fill(base);
      part.geometry.setAttribute('aPrismaBase', new THREE.BufferAttribute(data, 1));
    }
    if (!base && !part.userData.batchStatic && !part.userData.instanceKind) return;
    // Keep a single main batch layout across owners. Depth and AO proxies omit the joint.
    ensurePrismaJoint(part.geometry);
    const materials = Array.isArray(part.material) ? part.material : [part.material];
    for (const material of materials) bindPrismaMotion(material, uniforms);
  });
}

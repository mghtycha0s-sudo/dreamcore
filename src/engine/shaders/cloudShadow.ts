import * as THREE from 'three';
import { addWaterLight, waterLightFx } from './waterLight';

/**
 * Slow cloud shadows drifting across the island. Shared by the meadow, water
 * and every pastel building material; strength follows the mood (0 at night).
 * The wandering light shares the cloud clock but keeps its own five mood colours.
 */
export const cloudFx = {
  uCloudTime: { value: 0 },
  uCloudShadow: { value: 0 },
  uWanderLight: { value: false },
  uWanderTint: { value: new THREE.Color() },
  uColorDrift: { value: false },
  uColorDriftTime: { value: 0 }
};

export const CLOUD_SHADOW_GLSL = /* glsl */ `
  uniform float uCloudTime;
  uniform float uCloudShadow;
  uniform bool uWanderLight;
  uniform vec3 uWanderTint;
  uniform bool uColorDrift;
  uniform float uColorDriftTime;
  float csHash(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
  float csNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(csHash(i), csHash(i + vec2(1, 0)), u.x), mix(csHash(i + vec2(0, 1)), csHash(i + vec2(1, 1)), u.x), u.y);
  }
  /** 0 = full sun, up to uCloudShadow under a cloud. */
  float cloudShadowAt(vec3 wp) {
    vec2 p = wp.xz * 0.075 + vec2(uCloudTime * 0.02, uCloudTime * 0.011);
    float n = csNoise(p) * 0.6 + csNoise(p * 2.1 + 3.7) * 0.28 + csNoise(p * 4.6 - 1.3) * 0.12;
    return smoothstep(0.44, 0.6, n) * uCloudShadow;
  }

  // Two overlapping cloud openings. Their slightly different speeds reshape
  // the pools of light without sliding the pattern across the screen.
  vec3 wanderingLight(vec3 lit, vec3 wp) {
    if (!uWanderLight) return lit;
    vec2 p = wp.xz * vec2(0.094, 0.122);
    vec2 drift = uCloudTime * vec2(0.015, 0.009);
    float veil = csNoise(p + drift + vec2(6.7, -3.4));
    vec2 q = mat2(1.48, 0.91, -0.91, 1.48) * (p + drift * 0.74);
    float opening = csNoise(q + vec2(2.1, 7.6) + 0.45 * veil);
    float light = smoothstep(0.42, 0.79, 0.68 * veil + 0.32 * opening);
    // Lift dark colours gently and roll off before pale stone reaches bloom.
    float peak = max(lit.r, max(lit.g, lit.b));
    vec3 gain = (lit * 0.62 + 0.009) / (1.0 + 2.8 * peak);
    return lit + light * uWanderTint * gain;
  }

  vec3 driftingLightTint(vec2 xz, vec3 direct, vec3 indirect) {
    vec2 district = xz * 0.28;
    float time = uColorDriftTime * 0.26 + 2.3 * csNoise(district * 0.62 + 7.0);
    float warm = mod(floor(time), 2.0);
    // Alternate recognizably different tints, with a quiet stretch between transitions.
    float hue = mix(warm, 1.0 - warm, smoothstep(0.48, 0.85, fract(time)));

    const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
    float directLight = dot(max(direct, vec3(0.0)), luma);
    float indirectLight = dot(max(indirect, vec3(0.0)), luma);
    float shade = 1.0 - smoothstep(0.16, 0.70, directLight / max(directLight + indirectLight, 0.02));
    vec3 surface = mix(vec3(0.90, 1.025, 1.18), vec3(1.17, 0.952, 0.93), hue);
    vec3 shadow = mix(vec3(0.80, 1.015, 1.28), vec3(1.24, 0.925, 1.00), hue);
    return mix(surface, shadow, shade);
  }
`;

export function withDriftingLight(fragmentShader: string, worldPosition: string, colorDrift = true): string {
  const tint = colorDrift ? /* glsl */ `
    if (uColorDrift) {
      totalDiffuse *= driftingLightTint(${worldPosition}.xz, reflectedLight.directDiffuse, reflectedLight.indirectDiffuse);
    }` : '';
  return fragmentShader.replace('#include <transmission_fragment>', /* glsl */ `
    ${tint}
    totalDiffuse = wanderingLight(totalDiffuse, ${worldPosition});
    #include <transmission_fragment>`);
}

/** World position of the vertex, also for instanced and batched meshes. */
export const WORLD_POS_VERTEX = /* glsl */ `
  vec4 csWorld = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    csWorld = batchingMatrix * csWorld;
  #endif
  #ifdef USE_INSTANCING
    csWorld = instanceMatrix * csWorld;
  #endif
  csWorld = modelMatrix * csWorld;
`;

/**
 * Materials whose shader hook reads only shared uniforms and never the material's own
 * colour: two of them that differ in colour alone may share one draw call with the
 * colour given per instance (see BuildingBatches).
 */
export const colourFreeShaderHooks = new WeakSet<THREE.Material>();

/** Adds drifting cloud shadows to a standard material (chains any existing hook). */
export function withCloudShadow<T extends THREE.MeshStandardMaterial>(material: T): T {
  return withWorldLight(material, 'cloud');
}

/** Reuse the same world coordinates on tiles and rocks without changing their base lighting. */
export function withWaterLight<T extends THREE.MeshStandardMaterial>(material: T): T {
  return withWorldLight(material, 'shore');
}

export function withWanderLight<T extends THREE.MeshStandardMaterial>(material: T): T {
  return withWorldLight(material, 'vegetation');
}

function withWorldLight<T extends THREE.MeshStandardMaterial>(material: T, mode: 'cloud' | 'shore' | 'vegetation'): T {
  const previous = material.onBeforeCompile;
  const colourFree = previous === THREE.Material.prototype.onBeforeCompile || colourFreeShaderHooks.has(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, cloudFx);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCloudWorld;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${WORLD_POS_VERTEX}\nvCloudWorld = csWorld.xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec3 vCloudWorld;\n' + CLOUD_SHADOW_GLSL);
    if (mode === 'cloud') {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - cloudShadowAt(vCloudWorld);');
    }
    shader.fragmentShader = withDriftingLight(shader.fragmentShader, 'vCloudWorld', mode === 'cloud');
    if (mode !== 'vegetation') {
      Object.assign(shader.uniforms, waterLightFx);
      shader.fragmentShader = addWaterLight(shader.fragmentShader, 'vCloudWorld');
    }
  };
  const previousKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${previousKey()}|world-light:${mode}`;
  if (colourFree) colourFreeShaderHooks.add(material);
  return material;
}

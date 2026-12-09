import * as THREE from 'three';

/**
 * Slow cloud shadows drifting across the island. Shared by the meadow, water
 * and every pastel building material; strength follows the mood (0 at night).
 * The SceneManager updates both values every frame.
 */
export const cloudFx = {
  uCloudTime: { value: 0 },
  uCloudShadow: { value: 0 }
};

export const CLOUD_SHADOW_GLSL = /* glsl */ `
  uniform float uCloudTime;
  uniform float uCloudShadow;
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
`;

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

/** Adds drifting cloud shadows to a standard material (chains any existing hook). */
export function withCloudShadow<T extends THREE.MeshStandardMaterial>(material: T): T {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, cloudFx);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCloudWorld;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${WORLD_POS_VERTEX}\nvCloudWorld = csWorld.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCloudWorld;\n${CLOUD_SHADOW_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - cloudShadowAt(vCloudWorld);');
  };
  const previousKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${previousKey()}|cloud-shadow`;
  return material;
}

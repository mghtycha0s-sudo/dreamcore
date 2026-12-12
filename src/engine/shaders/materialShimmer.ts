import * as THREE from 'three';
import { colourFreeShaderHooks } from './cloudShadow';

/** All finishes share one switch and one light direction, including batched copies. */
export const shimmerFx = {
  uMaterialShimmer: { value: false },
  uShimmerSun: { value: new THREE.Vector3() },
  uShimmerLight: { value: new THREE.Color() }
};

const finishes = {
  // The cloud hook already provides continuous coordinates across plaster batches.
  plaster: /* glsl */ `
    vec2 wall = vec2(vCloudWorld.x + 0.73 * vCloudWorld.z, vCloudWorld.y + 0.37 * vCloudWorld.z);
    float wash = csNoise(wall * 1.65) * 0.72 + csNoise(wall * 5.3) * 0.28;
    totalDiffuse *= 1.0 + (wash - 0.5) * 0.15;
    totalSpecular += pearl * rim * 0.036;
  `,
  tile: /* glsl */ `
    // The existing pool map has four glazed squares per repeat. Leave the grout matte.
    vec2 grid = vMapUv * 4.0 - 0.03125;
    vec2 edge = abs(fract(grid + 0.5) - 0.5);
    float glaze = smoothstep(0.022, 0.09, min(edge.x, edge.y));
    glaze = mix(glaze, 0.81, smoothstep(0.16, 0.58, length(fwidth(grid))));
    totalSpecular += glaze * (pearl * (0.045 + 0.15 * rim) + glint * 0.18);
  `,
  ceramic: /* glsl */ `
    totalDiffuse *= vec3(1.025, 1.0, 0.963);
    totalSpecular += pearl * (0.019 + 0.16 * rim) + glint * vec3(0.18, 0.14, 0.11);
  `,
  metal: /* glsl */ `
    float horizon = 1.0 - smoothstep(0.0, 0.32, abs(reflected.y - 0.14));
    vec3 alloy = mix(vec3(1.0), diffuseColor.rgb, 0.68);
    totalSpecular += alloy * (pearl * (0.22 * rim + 0.17 * horizon) + glint * 0.34);
  `
};

/** Chain the existing material hook. No material-specific tint uniforms, so
 * BuildingBatches can still supply all the colours in a single draw. */
export function withMaterialShimmer<T extends THREE.MeshStandardMaterial>(material: T, finish: keyof typeof finishes): T {
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey.bind(material);
  const tintable = previous === THREE.Material.prototype.onBeforeCompile || colourFreeShaderHooks.has(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, shimmerFx);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform bool uMaterialShimmer;
        uniform vec3 uShimmerSun;
        uniform vec3 uShimmerLight;`)
      .replace('#include <transmission_fragment>', /* glsl */ `
        if (uMaterialShimmer) {
          vec3 eye = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
          float facing = clamp(abs(dot(normal, eye)), 0.0, 1.0);
          float rim = (1.0 - facing) * (1.0 - facing);
          vec3 reflected = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
          vec3 pearl = mix(vec3(1.0, 0.74, 0.68), vec3(0.54, 0.87, 1.0),
            smoothstep(0.12, 0.82, facing)) * uShimmerLight;
          vec3 glint = uShimmerLight * smoothstep(0.81, 0.998, dot(reflected, uShimmerSun));
          ${finishes[finish]}
        }
        #include <transmission_fragment>`);
  };
  material.customProgramCacheKey = () => `${previousKey()}|shimmer:${finish}`;
  if (tintable) colourFreeShaderHooks.add(material);
  return material;
}

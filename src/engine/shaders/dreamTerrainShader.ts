import * as THREE from 'three';
import { HALF_GRID } from '../../state/worldState';
import { CLOUD_SHADOW_GLSL, cloudFx, withDriftingLight } from './cloudShadow';
import { addWaterLight, waterLightFx } from './waterLight';
import { addIndirectLight, indirectFx } from './indirectLight';

export interface DreamTerrainUniforms {
  uMoistureMap: { value: THREE.DataTexture };
  uTerrainSpan: { value: number };
  uGridOpacity: { value: number };
  uHoverPos: { value: THREE.Vector2 };
  uHoverActive: { value: number };
  uTime: { value: number };
  uVolcano: { value: THREE.Vector3 };
  uNightTint: { value: number };
  uMeadowDetail: { value: number };
  uContactShade: { value: number };
}

const GLSL_HELPERS = /* glsl */ `
  varying vec3 vWorldPos;
  uniform sampler2D uMoistureMap;
  varying vec2 vStone;
  uniform float uTerrainSpan;
  uniform float uGridOpacity;
  uniform vec2 uHoverPos;
  uniform float uHoverActive;
  uniform float uTime;
  uniform vec3 uVolcano;
  uniform float uNightTint;
  uniform float uMeadowDetail;
  uniform float uContactShade;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = rot * p * 2.04 + vec2(17.1, 31.7); a *= 0.5; }
    return v;
  }

  vec3 softMeadow(vec2 pos, float moisture, float macro, float detail, float pixelWidth) {
    // Keep the broad, quiet patches even with the richer summer greens.
    vec3 base = uLightBalance ? vec3(0.115, 0.415, 0.136) : vec3(0.135, 0.42, 0.30);
    vec3 sunny = uLightBalance ? vec3(0.285, 0.57, 0.155) : vec3(0.27, 0.56, 0.285);
    vec3 bank = uLightBalance ? vec3(0.073, 0.315, 0.153) : vec3(0.085, 0.335, 0.26);
    vec3 meadow = mix(base, sunny, smoothstep(0.24, 0.77, macro));
    meadow = mix(meadow, bank, smoothstep(0.16, 0.90, moisture) * 0.82);
    meadow *= 1.0 + (detail - 0.47) * 0.085;

    // The existing detail field defines little drifts of flowers. Jitter their centres
    // in world space and soften each silhouette over a pixel as the camera moves.
    if (uMeadowDetail > 0.0) {
      float flowerMask = smoothstep(0.55, 0.71, detail) * (1.0 - smoothstep(0.48, 0.72, moisture));
      vec2 p = pos * 6.0;
      vec2 cell = floor(p);
      float seed = hash21(cell);
      vec2 center = 0.5 + (vec2(hash21(cell + 3.1), hash21(cell + 7.7)) - 0.5) * 0.34;
      float radius = mix(0.19, 0.265, seed);
      float aa = clamp(3.0 * pixelWidth, 0.025, 0.14);
      float bloom = 1.0 - smoothstep(radius - aa, radius + aa, length(fract(p) - center));
      vec3 petals = mix(vec3(0.98, 0.66, 0.73), vec3(1.0, 0.9, 0.64), step(0.83, seed));
      meadow = mix(meadow, petals, 0.70 * uMeadowDetail * flowerMask * step(0.65, seed) * bloom);
    }
    return meadow;
  }
`;

/**
 * Lush moss-green meadow, dark violet-grey crags on steep slopes, a pink volcano
 * and soft wet banks. Smooth (not pixelated) noise keeps the miniature look clean.
 */
export function createDreamTerrainMaterial(
  moistureTexture: THREE.DataTexture,
  terrainSpan: number,
  volcano: { x: number; z: number; radius: number }
): { material: THREE.MeshStandardMaterial; uniforms: DreamTerrainUniforms } {
  const uniforms: DreamTerrainUniforms = {
    uMoistureMap: { value: moistureTexture },
    uTerrainSpan: { value: terrainSpan },
    uGridOpacity: { value: 0 },
    uHoverPos: { value: new THREE.Vector2(0, 0) },
    uHoverActive: { value: 0.0 },
    uTime: { value: 0.0 },
    uVolcano: { value: new THREE.Vector3(volcano.x, volcano.z, volcano.radius) },
    uNightTint: { value: 0 },
    uMeadowDetail: { value: 0 },
    uContactShade: { value: 1 }
  };

  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0 });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, cloudFx, waterLightFx, indirectFx);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
         varying vec3 vWorldPos;
         attribute float aWallHeight;
         varying vec2 vStone;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
         vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vStone = vec2(aWallHeight, normal.y);`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
         ${GLSL_HELPERS}
         ${CLOUD_SHADOW_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>

        vec2 mUv = clamp((vWorldPos.xz / uTerrainSpan) + 0.5, 0.002, 0.998);
        vec4 mData = texture2D(uMoistureMap, mUv);
        float moisture = mData.r;
        float bankWetness = mData.g;
        float inPlayable = 1.0 - step(${HALF_GRID.toFixed(1)}, max(abs(vWorldPos.x), abs(vWorldPos.z)));

        vec3 dx = dFdx(vWorldPos), dy = dFdy(vWorldPos);
        float macro = fbm(vWorldPos.xz * (uSoftMeadow ? 0.085 : 0.12));
        float detail = fbm(vWorldPos.xz * 0.9 + vec2(5.2, -3.1));
        vec3 meadow;
        if (uSoftMeadow) {
          meadow = softMeadow(vWorldPos.xz, moisture, macro, detail, max(length(dx.xz), length(dy.xz)));
        } else {
          float fine = vnoise(vWorldPos.xz * 9.0);
          vec3 mossDeep  = vec3(0.05, 0.22, 0.08);
          vec3 moss      = vec3(0.13, 0.40, 0.11);
          vec3 mossLight = vec3(0.34, 0.60, 0.12);
          meadow = mix(moss, mossLight, smoothstep(0.35, 0.75, macro) * 0.75);
          meadow = mix(meadow, mossDeep, smoothstep(0.25, 0.9, moisture) * 0.55);
          meadow *= 0.9 + 0.2 * detail + (fine - 0.5) * 0.08;
          float flower = step(0.985, hash21(floor(vWorldPos.xz * 14.0))) * step(moisture, 0.7);
          meadow = mix(meadow, vec3(0.95, 0.78, 0.86), flower * 0.7);
        }

        vec3 faceN = normalize(cross(dx, dy));
        // Interpolated slope keeps grass from breaking into isolated triangles
        // across a ridge. Retain the low banks and grassy plateau tops.
        float steep = 1.0 - smoothstep(0.62, 0.84, abs(vStone.y));
        float high = smoothstep(0.94, 1.82, vWorldPos.y + (detail - 0.47) * 0.45) * (1.0 - inPlayable);
        float rockMask = max(steep, high);
        vec3 rock = mix(vec3(0.20, 0.20, 0.31), vec3(0.335, 0.315, 0.415),
                        smoothstep(0.45, 4.7, vWorldPos.y));
        if (vStone.x > 0.0) {
          // Match the old moss rock's dark midtone without its high-frequency speckle.
          rockMask = 1.0;
          rock = mix(vec3(0.078, 0.076, 0.097), vec3(0.148, 0.136, 0.158),
                     smoothstep(0.28, 1.0, vStone.x));
          rock += vec3(0.024, 0.019, 0.018) * smoothstep(0.90, 1.0, vStone.x);
        }
        rock *= 1.0 + 0.21 * (detail - 0.47) + 0.155 * (abs(faceN.y) - 0.5);
        // Pink volcano body with a darker crater
        float dv = length(vWorldPos.xz - uVolcano.xy) / uVolcano.z;
        float volcanoMask = smoothstep(1.0, 0.55, dv) * smoothstep(0.8, 1.6, vWorldPos.y);
        vec3 volcanoRock = mix(vec3(0.72, 0.42, 0.50), vec3(0.84, 0.55, 0.60), detail);
        volcanoRock = mix(volcanoRock, vec3(0.40, 0.20, 0.28), smoothstep(0.3, 0.12, dv));

        vec3 surfaceCol = mix(meadow, rock, rockMask);
        surfaceCol = mix(surfaceCol, volcanoRock, volcanoMask);

        // Wet, darker teal-brown banks and a murky stream bed under the water.
        vec3 bank = vec3(0.16, 0.20, 0.17);
        float wet = clamp((1.0 - smoothstep(-0.05, 0.09, vWorldPos.y)) * 0.9 + smoothstep(0.18, 0.54, bankWetness) * 0.5, 0.0, 1.0);
        surfaceCol = mix(surfaceCol, bank, wet);
        surfaceCol = mix(surfaceCol, vec3(0.06, 0.12, 0.14), smoothstep(-0.08, -0.4, vWorldPos.y));

        // Cool moonlit lift for the night mood
        surfaceCol = mix(surfaceCol, surfaceCol * vec3(0.8, 0.85, 1.25), uNightTint * 0.5);

        // Hairline dotted build grid, boosted around the cursor in build mode
        if (inPlayable > 0.5 && vWorldPos.y > 0.05) {
          vec2 cellFract = fract(vWorldPos.xz);
          vec2 edgeDist = min(cellFract, 1.0 - cellFract);
          float minEdge = min(edgeDist.x, edgeDist.y);
          float lineMask = 1.0 - smoothstep(0.012, 0.034, minEdge);
          float alongCoord = (edgeDist.x < edgeDist.y) ? vWorldPos.z : vWorldPos.x;
          float dotPattern = step(0.35, fract(alongCoord * 8.0));
          float cursorDist = length(vWorldPos.xz - uHoverPos);
          float near = (1.0 - smoothstep(2.5, 8.0, cursorDist)) * uHoverActive;
          float gridAlpha = uGridOpacity * lineMask * (0.25 * dotPattern + near * (0.8 + 0.6 * dotPattern));
          surfaceCol = mix(surfaceCol, vec3(0.96, 0.90, 1.0), clamp(gridAlpha, 0.0, 0.42));
        }

        diffuseColor.rgb *= surfaceCol * mix(vec3(1.0), mix(vec3(0.6, 0.62, 0.66), vec3(1.0), mData.a), uContactShade);
        // Drifting cloud shadows, tinted slightly violet like the reference dioramas
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.6, 0.74), cloudShadowAt(vWorldPos));
        `)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        #include <emissivemap_fragment>
        // After dusk the meadow breathes tiny bioluminescent specks (never on rock or under water).
        if (uNightTint > 0.05 && vWorldPos.y > 0.04) {
          vec3 gdx = dFdx(vWorldPos), gdy = dFdy(vWorldPos);
          float levelGround = smoothstep(0.7, 0.9, abs(normalize(cross(gdx, gdy)).y));
          vec2 gp = vWorldPos.xz * 7.0;
          vec2 gc = floor(gp);
          float gr = hash21(gc + 17.0);
          vec2 off = vec2(hash21(gc + 3.1), hash21(gc + 7.7)) * 0.6 + 0.2;
          float speck = 1.0 - smoothstep(0.03, 0.11, length(fract(gp) - off));
          float pulse = 0.5 + 0.5 * sin(uTime * (0.6 + gr * 1.4) + gr * 30.0);
          vec3 tint = mix(vec3(0.45, 1.0, 0.75), vec3(0.85, 0.7, 1.0), step(0.6, hash21(gc + 9.3)));
          float rockFree = 1.0 - smoothstep(1.4, 2.6, vWorldPos.y);
          float glow = uSoftMeadow ? mix(0.15, 1.25, uMeadowDetail) : 1.6;
          totalEmissiveRadiance += tint * speck * step(0.82, gr) * pulse * levelGround * rockFree * smoothstep(0.05, 0.6, uNightTint) * glow;
        }
        `)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        #include <roughnessmap_fragment>
        vec2 rUv = clamp((vWorldPos.xz / uTerrainSpan) + 0.5, 0.002, 0.998);
        vec4 rData = texture2D(uMoistureMap, rUv);
        float wetEdge = clamp((1.0 - smoothstep(-0.05, 0.10, vWorldPos.y)) + rData.g * 0.55, 0.0, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.45, wetEdge);
        if (uWaterLight) {
          float damp = smoothstep(0.35, 0.93, rData.r) * smoothstep(0.04, 0.48, rData.g);
          roughnessFactor = mix(roughnessFactor, 0.24, damp);
        }
        `);
    shader.fragmentShader = withDriftingLight(shader.fragmentShader, 'vWorldPos');
    shader.fragmentShader = addWaterLight(shader.fragmentShader, 'vWorldPos', true);
    shader.fragmentShader = addIndirectLight(shader.fragmentShader, 'vWorldPos');
  };

  material.customProgramCacheKey = () => 'dreamcore-meadow-terrain-v6';
  return { material, uniforms };
}

import * as THREE from 'three';
import { HALF_GRID } from '../../state/worldState';
import { CLOUD_SHADOW_GLSL, cloudFx, withDriftingLight } from './cloudShadow';
import { addWaterLight, waterLightFx } from './waterLight';
import { addIndirectLight, indirectFx } from './indirectLight';
import { shimmerFx } from './materialShimmer';
import { LAWN_NOISE_GLSL, type LawnPatterns } from './lawnBake';

export interface DreamTerrainUniforms {
  uMoistureMap: { value: THREE.DataTexture };
  uTerrainSpan: { value: number };
  uGridOpacity: { value: number };
  uHoverPos: { value: THREE.Vector2 };
  uHoverActive: { value: number };
  uTime: { value: number };
  uWindTime: { value: number };
  uWindStrength: { value: number };
  uVolcano: { value: THREE.Vector3 };
  uNightTint: { value: number };
  uMeadowDetail: { value: number };
  uMeadowFlowers: { value: boolean };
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
  uniform float uWindTime;
  uniform float uWindStrength;
  uniform vec3 uVolcano;
  uniform float uNightTint;
  uniform float uMeadowDetail;
  uniform bool uMeadowFlowers;
  uniform float uContactShade;
  uniform vec3 uShimmerSun;

  ${LAWN_NOISE_GLSL}

  #ifdef LAWN_BAKED
    // Static lawn patterns, baked once (see lawnBake.ts) and fetched in main().
    uniform sampler2D uLawnBroad;
    uniform sampler2D uLawnFine;
    vec4 lawnBroad;
    vec4 lawnFine;
  #endif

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
    if (uMeadowFlowers && uMeadowDetail > 0.0) {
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

  /**
   * Traumrasen: short, velvety, timeless summer lawn. Broad terrain-following nuances
   * of sage, muted mint and warm yellow-green; anchored directional fibers when zoomed
   * in; and a soft grazing-light sheen whose direction shifts locally with passing wind.
   */
  vec3 dreamLawn(vec3 worldPos, float moisture, float pixelWidth, out float silkSheen) {
    vec2 pos = worldPos.xz;
    vec3 sage      = uLightBalance ? vec3(0.166, 0.456, 0.172) : vec3(0.162, 0.446, 0.272);
    vec3 mint      = uLightBalance ? vec3(0.142, 0.444, 0.208) : vec3(0.138, 0.436, 0.298);
    vec3 warmGreen = uLightBalance ? vec3(0.228, 0.504, 0.158) : vec3(0.218, 0.492, 0.248);
    vec3 coolBank  = uLightBalance ? vec3(0.106, 0.386, 0.198) : vec3(0.102, 0.376, 0.274);

    // Broad, continuous landform nuances (20–32 tile scale, coupled to terrain elevation)
    #ifdef LAWN_BAKED
      float broadSwell = lawnBroad.r;
      float broadHollow = lawnBroad.g;
    #else
      float broadSwell = fbm2(pos * 0.044 + vec2(3.1, -2.4));
      float broadHollow = fbm2(pos * 0.032 + vec2(-6.7, 4.9));
    #endif
    float relief = smoothstep(0.20, 0.44, worldPos.y);
    float warmMix = clamp(relief * 0.42 + smoothstep(0.28, 0.74, broadSwell) * 0.58, 0.0, 1.0);
    vec3 meadow = mix(sage, warmGreen, warmMix * 0.72);
    meadow = mix(meadow, mint, smoothstep(0.34, 0.72, broadHollow) * (1.0 - moisture) * 0.46);
    meadow = mix(meadow, coolBank, smoothstep(0.06, 0.88, moisture) * 0.74);

    // Resting grass lay direction (curves lazily over ~10 tiles; never straight mowing stripes)
    #ifdef LAWN_BAKED
      float layAngle = lawnBroad.b;
    #else
      float layAngle = (vnoise(pos * 0.085 + vec2(4.2, -1.9)) - 0.5) * 3.4
                     + (vnoise(pos * 0.19 - vec2(2.7, 5.1)) - 0.5) * 1.1;
    #endif
    vec2 layDir = vec2(cos(layAngle), sin(layAngle));
    vec2 layPerp = vec2(-layDir.y, layDir.x);

    // Nyquist-clamped closeup directional grass fibers, strictly anchored in world space
    float zoomCoarse = uMeadowDetail * (1.0 - smoothstep(0.015, 0.033, pixelWidth));
    float zoomFine = uMeadowDetail * (1.0 - smoothstep(0.0075, 0.0185, pixelWidth));
    float fiber = 0.0;
    if (zoomCoarse > 0.001) {
      #ifdef LAWN_BAKED
        vec2 warp = (lawnFine.gb - 0.5) * 0.82;
      #else
        vec2 warp = (vec2(vnoise(pos * 3.6), vnoise(pos * 3.6 + 19.3)) - 0.5) * 0.82;
      #endif
      vec2 q1 = vec2(dot(pos, layDir) * 11.5, dot(pos, layPerp) * 28.5) + warp;
      float f1 = vnoise(q1) - 0.5;
      float f2 = 0.0;
      if (zoomFine > 0.001) {
        vec2 dir2 = layDir * 0.927 + layPerp * 0.375;
        vec2 perp2 = vec2(-dir2.y, dir2.x);
        vec2 q2 = vec2(dot(pos, dir2) * 20.5, dot(pos, perp2) * 50.0);
        f2 = (vnoise(q2 + 7.3) - 0.5) * zoomFine;
      }
      fiber = f1 * zoomCoarse + f2 * 0.62;
      meadow *= 1.0 + fiber * 0.095;
    }

    // Local breeze rotates the blade lean direction in place (motionless when uWindStrength == 0)
    vec2 windBend = vec2(0.0);
    float gustPatch = 0.0;
    if (uWindStrength > 0.001) {
      float wt = uWindTime;
      float airA = vnoise(pos * 0.072 + vec2(-wt * 0.32, -wt * 0.18));
      float airB = vnoise(pos * 0.112 + vec2(-wt * 0.16, wt * 0.25) + 13.7);
      float eddy = vnoise(pos * 0.155 - vec2(wt * 0.10, wt * 0.13) + 29.1);
      gustPatch = smoothstep(0.38, 0.80, airA * 0.58 + airB * 0.42) * uWindStrength;
      float gustAngle = 2.38 + (eddy - 0.5) * 1.45 + (airB - 0.5) * 0.55;
      windBend = vec2(cos(gustAngle), sin(gustAngle)) * gustPatch * 0.62;
    }
    vec2 bladeLean = mix(layDir * 0.24, windBend, clamp(gustPatch * 0.86, 0.0, 0.84))
                   + layDir * (fiber * 0.18);

    // Grazing-angle silky sheen: strongest in low afternoon/morning light, calm at noon & night
    vec2 sunHoriz = normalize(uShimmerSun.xz + vec2(1e-5));
    float lowLight = (1.0 - smoothstep(0.28, 0.84, uShimmerSun.y)) * (1.0 - 0.85 * uNightTint);
    float align = dot(bladeLean, -sunHoriz);
    float silk = smoothstep(-0.12, 0.34, align) * clamp(length(bladeLean) * 2.3, 0.0, 1.0);
    silk *= 0.84 + 0.34 * clamp(fiber + 0.5, 0.0, 1.0);
    silkSheen = silk * lowLight * (0.14 + 0.11 * zoomCoarse);

    // Sparse, small irregular flower drifts in cream-white, pale rose and butter-yellow
    float flowerFade = uMeadowDetail * (1.0 - smoothstep(0.017, 0.034, pixelWidth));
    if (uMeadowFlowers && flowerFade > 0.001) {
      #ifdef LAWN_BAKED
        float cluster = lawnBroad.a;
        float sub = lawnFine.a;
      #else
        float cluster = fbm2(pos * 0.36 + vec2(-9.4, 6.2));
        float sub = vnoise(pos * 1.18 + vec2(3.7, -4.8));
      #endif
      float dryMask = 1.0 - smoothstep(0.38, 0.66, moisture);
      float driftMask = smoothstep(0.61, 0.73, cluster) * smoothstep(0.48, 0.68, sub) * dryMask;
      if (driftMask > 0.001) {
        vec2 p = pos * 6.4;
        vec2 cell = floor(p);
        float seed = hash21(cell + 11.0);
        vec2 center = 0.5 + (vec2(hash21(cell + 3.1), hash21(cell + 7.7)) - 0.5) * 0.42;
        float radius = mix(0.145, 0.225, seed);
        float aa = clamp(2.8 * pixelWidth, 0.024, 0.13);
        float bloom = 1.0 - smoothstep(radius - aa, radius + aa, length(fract(p) - center));
        float huePick = fract(seed * 7.13 + cluster * 0.6);
        vec3 cream = vec3(0.97, 0.94, 0.86);
        vec3 paleRose = vec3(0.96, 0.77, 0.83);
        vec3 butter = vec3(0.98, 0.89, 0.58);
        vec3 petals = huePick < 0.46 ? cream : (huePick < 0.80 ? paleRose : butter);
        meadow = mix(meadow, petals, 0.68 * flowerFade * driftMask * step(0.56, seed) * bloom);
        // Flowers sit matte on top of the grass sheen
        silkSheen *= 1.0 - driftMask * step(0.56, seed) * bloom;
      }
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
  volcano: { x: number; z: number; radius: number },
  lawn?: LawnPatterns
): { material: THREE.MeshStandardMaterial; uniforms: DreamTerrainUniforms } {
  const uniforms: DreamTerrainUniforms = {
    uMoistureMap: { value: moistureTexture },
    uTerrainSpan: { value: terrainSpan },
    uGridOpacity: { value: 0 },
    uHoverPos: { value: new THREE.Vector2(0, 0) },
    uHoverActive: { value: 0.0 },
    uTime: { value: 0.0 },
    uWindTime: { value: 0.0 },
    uWindStrength: { value: 0.4 },
    uVolcano: { value: new THREE.Vector3(volcano.x, volcano.z, volcano.radius) },
    uNightTint: { value: 0 },
    uMeadowDetail: { value: 0 },
    uMeadowFlowers: { value: true },
    uContactShade: { value: 1 }
  };

  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0 });

  // Without the define the shader computes every pattern live, as before the bake.
  const lawnUniforms = lawn && {
    uLawnBroad: { value: lawn.broadTexture },
    uLawnFine: { value: lawn.fineTexture }
  };
  if (lawn) material.defines = { ...material.defines, LAWN_BAKED: '' };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, lawnUniforms, cloudFx, waterLightFx, indirectFx, shimmerFx);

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
        float pixelWidth = max(length(dx.xz), length(dy.xz));
        #ifdef LAWN_BAKED
          vec2 lawnUv = vWorldPos.xz / uTerrainSpan + 0.5;
          lawnBroad = texture2D(uLawnBroad, lawnUv);
          lawnFine = texture2D(uLawnFine, lawnUv);
          float detail = lawnFine.r;
        #else
          float detail = fbm(vWorldPos.xz * 0.9 + vec2(5.2, -3.1));
        #endif
        float dreamSilkSheen = 0.0;
        vec3 meadow;
        if (uDreamLawn) {
          meadow = dreamLawn(vWorldPos, moisture, pixelWidth, dreamSilkSheen);
        } else if (uSoftMeadow) {
          float macro = fbm(vWorldPos.xz * 0.085);
          meadow = softMeadow(vWorldPos.xz, moisture, macro, detail, pixelWidth);
        } else {
          float macro = fbm(vWorldPos.xz * 0.12);
          float fine = vnoise(vWorldPos.xz * 9.0);
          vec3 mossDeep  = vec3(0.05, 0.22, 0.08);
          vec3 moss      = vec3(0.13, 0.40, 0.11);
          vec3 mossLight = vec3(0.34, 0.60, 0.12);
          meadow = mix(moss, mossLight, smoothstep(0.35, 0.75, macro) * 0.75);
          meadow = mix(meadow, mossDeep, smoothstep(0.25, 0.9, moisture) * 0.55);
          meadow *= 0.9 + 0.2 * detail + (fine - 0.5) * 0.08;
          if (uMeadowFlowers) {
            float flower = step(0.985, hash21(floor(vWorldPos.xz * 14.0))) * step(moisture, 0.7);
            meadow = mix(meadow, vec3(0.95, 0.78, 0.86), flower * 0.7);
          }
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
        dreamSilkSheen *= (1.0 - rockMask) * (1.0 - volcanoMask) * (1.0 - wet) * step(0.06, vWorldPos.y);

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
        // Legacy meadow night specks; Traumrasen keeps the lawn calm at night.
        if (!uDreamLawn && uNightTint > 0.05 && vWorldPos.y > 0.04) {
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
        `)
      .replace('#include <transmission_fragment>', /* glsl */ `
        if (dreamSilkSheen > 0.0001) {
          float sunLuma = dot(reflectedLight.directDiffuse, vec3(0.30, 0.58, 0.12));
          vec3 warmSilk = mix(reflectedLight.directDiffuse, vec3(sunLuma) * vec3(1.16, 1.08, 0.78), 0.45);
          totalDiffuse += warmSilk * dreamSilkSheen;
        }
        #include <transmission_fragment>`);
    shader.fragmentShader = withDriftingLight(shader.fragmentShader, 'vWorldPos');
    shader.fragmentShader = addWaterLight(shader.fragmentShader, 'vWorldPos', true);
    shader.fragmentShader = addIndirectLight(shader.fragmentShader, 'vWorldPos');
  };

  material.customProgramCacheKey = () => 'dreamcore-meadow-terrain-v8';
  return { material, uniforms };
}

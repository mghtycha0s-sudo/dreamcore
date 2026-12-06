import * as THREE from 'three';

export interface DesertTerrainUniforms {
  uMoistureMap: { value: THREE.DataTexture };
  uTerrainSpan: { value: number };
  uGridSubtlety: { value: number };
  uHoverPos: { value: THREE.Vector2 };
  uHoverActive: { value: number };
  uTime: { value: number };
}

const GLSL_NOISE_HELPERS = /* glsl */ `
  varying vec3 vWorldPos;
  uniform sampler2D uMoistureMap;
  uniform float uTerrainSpan;
  uniform float uGridSubtlety;
  uniform vec2 uHoverPos;
  uniform float uHoverActive;
  uniform float uTime;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbmTerrain(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.04 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }
`;

export function createDesertTerrainMaterial(
  moistureTexture: THREE.DataTexture,
  terrainSpan: number
): { material: THREE.MeshStandardMaterial; uniforms: DesertTerrainUniforms } {
  const uniforms: DesertTerrainUniforms = {
    uMoistureMap: { value: moistureTexture },
    uTerrainSpan: { value: terrainSpan },
    uGridSubtlety: { value: 0.14 },
    uHoverPos: { value: new THREE.Vector2(0, 0) },
    uHoverActive: { value: 0.0 },
    uTime: { value: 0.0 }
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.01
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMoistureMap = uniforms.uMoistureMap;
    shader.uniforms.uTerrainSpan = uniforms.uTerrainSpan;
    shader.uniforms.uGridSubtlety = uniforms.uGridSubtlety;
    shader.uniforms.uHoverPos = uniforms.uHoverPos;
    shader.uniforms.uHoverActive = uniforms.uHoverActive;
    shader.uniforms.uTime = uniforms.uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         ${GLSL_NOISE_HELPERS}`
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>

        vec2 mUv = clamp((vWorldPos.xz / uTerrainSpan) + 0.5, 0.002, 0.998);
        vec4 mData = texture2D(uMoistureMap, mUv);
        float rawMoisture = mData.r;
        float bankWetness = mData.g;
        float inPlayable = mData.b;

        // Pixel-snapped world sample coordinate for crisp retro ground texture grain
        vec2 pixWorld = floor(vWorldPos.xz * 24.0) / 24.0;
        float macroNoise = fbmTerrain(pixWorld * 0.14);
        float detailNoise = fbmTerrain(pixWorld * 0.95 + vec2(5.2, -3.1));
        float fineSpeck = hash21(floor(vWorldPos.xz * 28.0));

        // Quantized dune & ripple bands for authentic retro pixel-art shading
        float rippleWave = sin(pixWorld.x * 6.5 + pixWorld.y * 2.8 + macroNoise * 5.0) * 0.5 + 0.5;
        float sandTone = floor((macroNoise * 0.72 + rippleWave * 0.28) * 5.0) / 5.0;

        vec3 sandLight = vec3(0.90, 0.74, 0.50); // Warm sunlit sand
        vec3 sandWarm  = vec3(0.83, 0.64, 0.40); // Dusty ochre midtone
        vec3 sandDune  = vec3(0.73, 0.53, 0.33); // Shaded dune ochre

        vec3 desertSand = mix(sandWarm, sandLight, sandTone);
        desertSand = mix(desertSand, sandDune, smoothstep(0.5, 2.4, vWorldPos.y) * 0.42);
        desertSand += (fineSpeck - 0.5) * 0.025;

        // Dark fertile Nile silt / mud along shore & canal trenches
        vec3 fertileMud = mix(
          vec3(0.36, 0.27, 0.19),
          vec3(0.46, 0.35, 0.24),
          floor(detailNoise * 4.0) / 4.0
        );

        // Muted earthy olive / sage oasis green matching reference illustrations
        float grassQuant = floor(detailNoise * 5.0) / 5.0;
        vec3 grassOlive = vec3(0.36, 0.49, 0.22);
        vec3 grassSage  = vec3(0.47, 0.59, 0.28);
        vec3 grassDeep  = vec3(0.26, 0.39, 0.18);
        vec3 oasisGreen = mix(grassOlive, grassSage, grassQuant);
        oasisGreen = mix(oasisGreen, grassDeep, smoothstep(0.58, 0.94, rawMoisture) * 0.38);
        oasisGreen += (fineSpeck - 0.5) * 0.028;

        // Stepped organic moisture transition
        float noisyMoisture = clamp(
          rawMoisture + (detailNoise - 0.48) * 0.26 * smoothstep(0.04, 0.35, rawMoisture),
          0.0,
          1.0
        );
        float quantMoist = floor(noisyMoisture * 6.0) / 6.0;

        float soilBand = smoothstep(0.10, 0.28, quantMoist);
        float grassBand = smoothstep(0.24, 0.52, quantMoist);

        vec3 surfaceCol = mix(desertSand, fertileMud * 1.28, soilBand * 0.52);
        surfaceCol = mix(surfaceCol, oasisGreen, grassBand);

        // Wet dark shoreline bank right at water edge
        float shoreMudMask = smoothstep(0.09, -0.05, vWorldPos.y) * 0.88 + smoothstep(0.34, 0.72, bankWetness) * 0.62;
        surfaceCol = mix(surfaceCol, fertileMud, clamp(shoreMudMask, 0.0, 1.0));

        // Delicate hair-thin / dotted buildable tile grid (subtle everywhere, boosted around cursor in build mode)
        if (inPlayable > 0.5 && vWorldPos.y > 0.05) {
          vec2 cellFract = fract(vWorldPos.xz);
          vec2 edgeDist = min(cellFract, 1.0 - cellFract);
          float minEdge = min(edgeDist.x, edgeDist.y);

          // Hairline width + subtle dotted stipple along tile edges
          float lineMask = 1.0 - smoothstep(0.012, 0.034, minEdge);
          float alongCoord = (edgeDist.x < edgeDist.y) ? vWorldPos.z : vWorldPos.x;
          float dotPattern = step(0.35, fract(alongCoord * 8.0));

          float cursorDist = length(vWorldPos.xz - uHoverPos);
          float cursorBoost = (1.0 - smoothstep(2.5, 7.5, cursorDist)) * uHoverActive * 0.30;
          float gridAlpha = (uGridSubtlety * dotPattern + cursorBoost) * lineMask;

          vec3 gridTint = mix(vec3(0.97, 0.90, 0.74), vec3(0.85, 0.92, 0.70), grassBand * 0.5);
          surfaceCol = mix(surfaceCol, gridTint, clamp(gridAlpha, 0.0, 0.42));
        }

        diffuseColor.rgb *= surfaceCol;
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        vec2 rUv = clamp((vWorldPos.xz / uTerrainSpan) + 0.5, 0.002, 0.998);
        vec4 rData = texture2D(uMoistureMap, rUv);
        float wetEdge = clamp(smoothstep(0.10, -0.05, vWorldPos.y) + rData.g * 0.55, 0.0, 1.0);
        roughnessFactor = mix(0.94, 0.84, smoothstep(0.2, 0.6, rData.r));
        roughnessFactor = mix(roughnessFactor, 0.52, wetEdge);
        `
      );
  };

  material.customProgramCacheKey = () => 'nile-haven-retro-desert-terrain-v2';

  return { material, uniforms };
}

import * as THREE from 'three';

export interface NileWaterUniforms {
  [uniform: string]: THREE.IUniform;
  uTime: { value: number };
  uMoistureMap: { value: THREE.DataTexture };
  uTerrainSpan: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSkyHorizonColor: { value: THREE.Color };
  uSkyZenithColor: { value: THREE.Color };
  uFogColor: { value: THREE.Color };
  uFogNear: { value: number };
  uFogFar: { value: number };
  uWindStrength: { value: number };
  uNightFactor: { value: number };
}

const WATER_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;
  varying vec3 vWorldPos;
  varying float vFogDepth;

  void main() {
    vec3 pos = position;
    vec4 worldPos = modelMatrix * vec4(pos, 1.0);

    float wave = sin(worldPos.x * 1.6 + uTime * 1.4) * cos(worldPos.z * 1.3 - uTime * 1.8);
    worldPos.y += wave * (0.008 + uWindStrength * 0.012);

    vWorldPos = worldPos.xyz;
    vec4 mvPosition = viewMatrix * worldPos;
    vFogDepth = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

// Retro Pixel-Styled Nile Water: Dusty Teal Depth Bands, Stepped Shoreline Foam & Crisp Pixel Wave Streaks
const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uMoistureMap;
  uniform float uTerrainSpan;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizonColor;
  uniform vec3 uSkyZenithColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uWindStrength;
  uniform float uNightFactor;

  varying vec3 vWorldPos;
  varying float vFogDepth;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.12, 567.89));
    p += dot(p, p + 33.41);
    return fract(p.x * p.y);
  }

  float wnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec2 mUv = clamp((vWorldPos.xz / uTerrainSpan) + 0.5, 0.002, 0.998);
    vec4 mData = texture2D(uMoistureMap, mUv);
    float waterDepth = mData.g;

    if (waterDepth < 0.08) {
      discard;
    }

    // Snap sample coordinate to a crisp world texel grid (20 texels per world unit)
    vec2 pixPos = floor(vWorldPos.xz * 20.0) / 20.0;
    float flow = uTime * (0.35 + uWindStrength * 0.35);

    float n1 = wnoise(pixPos * 2.1 + vec2(0.12 * uTime, -flow * 1.4));
    float n2 = wnoise(pixPos * 4.5 + vec2(-0.22 * uTime, -flow * 2.1));
    float waveVal = n1 * 0.6 + n2 * 0.4;

    // Calm, rich dusty turquoise-teal depth bands matching reference art
    float dayLight = mix(1.0, 0.24, uNightFactor);
    vec3 colShallow = vec3(0.28, 0.54, 0.58) * dayLight; // Coastal jade-teal
    vec3 colMid     = vec3(0.18, 0.42, 0.50) * dayLight; // Rich dusty Nile teal
    vec3 colDeep    = vec3(0.12, 0.31, 0.40) * dayLight; // Deep river slate-teal

    // Quantized depth steps + gentle wave modulation
    float steppedDepth = floor(clamp((waterDepth - 0.18) / 0.72 + (waveVal - 0.5) * 0.14, 0.0, 1.0) * 5.0) / 5.0;
    vec3 waterCol = mix(colShallow, colMid, smoothstep(0.0, 0.55, steppedDepth));
    waterCol = mix(waterCol, colDeep, smoothstep(0.45, 1.0, steppedDepth));

    // Minimal sky tint so the rich teal palette stays saturated
    waterCol = mix(waterCol, uSkyHorizonColor * dayLight, 0.04);

    // Crisp pixelated wave current streaks & sun glints in mid/deep water
    float streakField = wnoise(vec2(pixPos.x * 5.2, pixPos.y * 1.9 - flow * 2.4));
    float streakMask = step(0.79, streakField + (n2 - 0.5) * 0.18) * smoothstep(0.38, 0.58, waterDepth);
    vec3 glintCol = mix(vec3(0.76, 0.89, 0.88), uSunColor, 0.35) * mix(1.0, 0.42, uNightFactor);
    waterCol = mix(waterCol, glintCol, streakMask * 0.45);

    // Crisp stepped white shoreline foam line + secondary subtle inner ripple line
    float foamJitter = (wnoise(pixPos * 5.8 + vec2(uTime * 0.22, -flow * 0.8)) - 0.5) * 0.10;
    float dFoam = waterDepth + foamJitter;

    float outerFoam = step(0.20, dFoam) * (1.0 - step(0.36, dFoam));
    float innerRipple = step(0.43, dFoam) * (1.0 - step(0.47, dFoam)) * step(0.48, n1);

    vec3 foamWhite = vec3(0.94, 0.93, 0.87) * mix(1.0, 0.34, uNightFactor);
    waterCol = mix(waterCol, foamWhite, clamp(outerFoam * 0.86 + innerRipple * 0.42, 0.0, 0.88));

    float alpha = smoothstep(0.10, 0.28, waterDepth) * 0.94 + 0.05;

    // Scene fog integration
    float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
    waterCol = mix(waterCol, uFogColor, fogFactor);

    gl_FragColor = vec4(waterCol, alpha);
  }
`;

export function createNileWaterMaterial(
  moistureTexture: THREE.DataTexture,
  terrainSpan: number
): { material: THREE.ShaderMaterial; uniforms: NileWaterUniforms } {
  const uniforms: NileWaterUniforms = {
    uTime: { value: 0 },
    uMoistureMap: { value: moistureTexture },
    uTerrainSpan: { value: terrainSpan },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.5, 0.5).normalize() },
    uSunColor: { value: new THREE.Color(0xf6be77) },
    uSkyHorizonColor: { value: new THREE.Color(0xeabf86) },
    uSkyZenithColor: { value: new THREE.Color(0x5b7fa1) },
    uFogColor: { value: new THREE.Color(0xe6c493) },
    uFogNear: { value: 72 },
    uFogFar: { value: 165 },
    uWindStrength: { value: 0.45 },
    uNightFactor: { value: 0 }
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    depthWrite: false
  });

  return { material, uniforms };
}

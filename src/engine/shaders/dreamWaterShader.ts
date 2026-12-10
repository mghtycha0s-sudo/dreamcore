import * as THREE from 'three';
import { CLOUD_SHADOW_GLSL, cloudFx } from './cloudShadow';

export interface DreamWaterUniforms {
  uContactShade: { value: number };
  [uniform: string]: THREE.IUniform;
  uTime: { value: number };
  uMoistureMap: { value: THREE.DataTexture };
  uTerrainSpan: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uWindStrength: { value: number };
  uNightFactor: { value: number };
  /** The “false mirror”: the sky the water reflects is not the sky above it. */
  uMirrorZenith: { value: THREE.Color };
  uMirrorHorizon: { value: THREE.Color };
  uMirrorStars: { value: number };
  uMirrorMoon: { value: THREE.Color };
}

const WATER_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;
  varying vec3 vWorldPos;
  #include <fog_pars_vertex>

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    float wave = sin(worldPos.x * 1.1 + uTime * 0.7) * cos(worldPos.z * 0.9 - uTime * 0.9);
    worldPos.y += wave * (0.004 + uWindStrength * 0.008);
    vWorldPos = worldPos.xyz;
    vec4 mvPosition = viewMatrix * worldPos;
    #include <fog_vertex>
    gl_Position = projectionMatrix * mvPosition;
  }
`;

// Calm petrol / blue-grey water that mirrors a *different* sky (dreamcore signature).
const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uMoistureMap;
  uniform float uContactShade;
  uniform float uTerrainSpan;
  uniform float uElevated; // 1 = stream on a raised terrace (not in the moisture map)
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uWindStrength;
  uniform float uNightFactor;
  uniform vec3 uMirrorZenith;
  uniform vec3 uMirrorHorizon;
  uniform float uMirrorStars;
  uniform vec3 uMirrorMoon;

  varying vec3 vWorldPos;
  #include <fog_pars_fragment>
  ${CLOUD_SHADOW_GLSL}

  float hash21(vec2 p) {
    p = fract(p * vec2(234.12, 567.89));
    p += dot(p, p + 33.41);
    return fract(p.x * p.y);
  }
  float wnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  // The isometric camera looks at every pixel from the same direction, so the mirrored
  // sky is anchored in world space and only nudged by the ripples.
  vec3 mirrorSky(vec3 r, vec3 n) {
    vec2 wp = vWorldPos.xz + n.xz * 2.6;
    float band = 0.5 + 0.5 * sin(wp.x * 0.073 + wp.y * 0.087 + sin(wp.y * 0.21) * 0.36);
    vec3 col = mix(uMirrorHorizon, uMirrorZenith, clamp(r.y * 0.56 + band * 0.36, 0.0, 1.0));
    float veil = exp(-abs(band - 0.56) * 6.0);
    col += mix(uMirrorHorizon, uMirrorMoon, 0.42) * veil * 0.11;
    // Moon position first: by day a few ghost stars gather around its reflection
    vec2 moon = wp - vec2(-11.0, 9.2);
    float ghostStars = (1.0 - uNightFactor) * 0.55 * exp(-dot(moon, moon) * 0.035);
    // Fine pinprick stars
    vec2 sp = wp * 2.6;
    vec2 cell = floor(sp);
    float s = hash21(cell);
    float twinkle = 0.6 + 0.4 * sin(uTime * (1.2 + s * 3.0) + s * 50.0);
    vec2 starOffset = vec2(s - 0.5, fract(s * 37.2) - 0.5) * 0.48;
    float radius = length(fract(sp) - 0.5 - starOffset);
    float star = step(0.961, s) * (1.0 - smoothstep(0.035, 0.11 + min(fwidth(sp.x), 0.07), radius)) * twinkle;
    col += vec3(0.90, 0.94, 1.0) * star * max(uMirrorStars, ghostStars) * 1.5;
    // The disk breaks into a soft reflection as the ripples cross its edge.
    moon.x += 0.055 * sin(moon.y * 16.0 - uTime * 0.74);
    float md = length(moon);
    float disc = 1.0 - smoothstep(0.96, 1.14, md);
    float halo = exp(-md * md * 0.37) * 0.19;
    col += uMirrorMoon * (disc * (1.03 - 0.28 * clamp(md, 0.0, 1.0)) + halo);
    return col;
  }

  void main() {
    vec2 mUv = clamp((vWorldPos.xz / uTerrainSpan) + 0.5, 0.002, 0.998);
    vec4 mData = texture2D(uMoistureMap, mUv);
    if (uElevated > 0.5) mData = vec4(mData.r, 0.62, 0.32, 1.0);
    float waterDepth = mData.g;
    if (waterDepth < 0.27) discard;

    float flow = uTime * (0.12 + uWindStrength * 0.18);
    float n1 = wnoise(vWorldPos.xz * 1.6 + vec2(0.07 * uTime, -flow));
    float n2 = wnoise(vWorldPos.xz * 4.2 + vec2(-0.11 * uTime, -flow * 1.7));

    float dayLight = mix(1.0, 0.45, uNightFactor);
    vec3 colShallow = vec3(0.20, 0.42, 0.46) * dayLight;
    vec3 colMid     = vec3(0.08, 0.24, 0.30) * dayLight;
    vec3 colDeep    = vec3(0.03, 0.11, 0.17) * dayLight;
    float depth = max(smoothstep(0.09, 0.80, mData.b), 0.55 * smoothstep(0.51, 0.70, waterDepth));
    vec3 waterCol = mix(colShallow, colMid, smoothstep(0.0, 0.55, depth));
    waterCol = mix(waterCol, colDeep, smoothstep(0.45, 1.0, depth));

    // Gentle ripple normal and the reflected direction for an orthographic eye.
    vec2 wave = vWorldPos.xz;
    float a = sin(dot(wave, vec2(2.4, 6.1)) - flow * 4.5 + n1);
    float b = cos(dot(wave, vec2(-3.7, 3.9)) + flow * 3.2 + n2);
    float ripple = mix(0.018, 0.047, uWindStrength);
    vec3 N = normalize(vec3((n1 - 0.5) * 0.11 + a * ripple, 1.0, (n2 - 0.5) * 0.12 + b * ripple));
    vec3 V = isOrthographic
      ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
      : normalize(cameraPosition - vWorldPos);
    vec3 R = reflect(-V, N);
    float fresnel = 0.35 + 0.65 * pow(1.0 - max(dot(N, V), 0.0), 3.0);
    float mirrorAmount = fresnel * smoothstep(0.35, 0.9, depth + 0.3) * 0.85;
    waterCol = mix(waterCol, mirrorSky(R, N), mirrorAmount);

    // Soft sun glint
    vec3 H = normalize(normalize(uSunDir) + V);
    float horizonGlint = max(dot(N, H), 0.0);
    float spec = pow(horizonGlint, 155.0) * 0.48 + pow(horizonGlint, 38.0) * 0.052;
    waterCol += uSunColor * spec * (1.0 - uNightFactor * 0.78);
    float crest = smoothstep(0.64, 0.93, a * 0.70 + b * 0.30) * smoothstep(0.29, 0.72, n1);
    waterCol += uMirrorHorizon * crest * mix(0.024, 0.076, uWindStrength) * (0.5 + mirrorAmount);

    // Night plankton: slow glowing filaments drifting with the current
    float fil = wnoise(vWorldPos.xz * 0.9 + vec2(uTime * 0.04, -flow * 0.5));
    float strand = pow(1.0 - abs(fil * 2.0 - 1.0), 14.0);
    vec2 drift = vWorldPos.xz * 5.2 + vec2(n1 * 0.37, -flow * 1.2);
    float seed = hash21(floor(drift));
    float sparkle = 1.0 - smoothstep(0.025, 0.14, length(fract(drift) - 0.5));
    float pulse = 0.55 + 0.45 * sin(seed * 27.1 + uTime * 0.71);
    float sparks = step(0.96, seed) * sparkle * pulse;
    waterCol += vec3(0.19, 0.86, 1.0) * (strand * 0.16 + sparks * 0.85)
      * smoothstep(0.3, 1.0, uNightFactor) * smoothstep(0.3, 0.6, depth + 0.2);

    // Soft lilac-white shoreline foam
    float foamJitter = (wnoise(vWorldPos.xz * 5.0 + vec2(uTime * 0.15, -flow * 0.6)) - 0.5) * 0.10;
    float dFoam = waterDepth + foamJitter;
    float foam = smoothstep(0.47, 0.50, dFoam) * (1.0 - smoothstep(0.52, 0.56, dFoam));
    float wash = (smoothstep(0.46, 0.53, dFoam) - smoothstep(0.58, 0.72, dFoam))
      * smoothstep(0.24, 0.85, n1 * 0.7 + n2 * 0.3);
    float shoreline = 1.0 - uElevated;
    waterCol += vec3(0.20, 0.45, 0.43) * wash * shoreline * dayLight;
    waterCol = mix(waterCol, vec3(0.92, 0.88, 1.0) * mix(1.0, 0.45, uNightFactor), foam * 0.42 * shoreline);

    float alpha = mix(0.82, 1.0, smoothstep(0.52, 0.83, waterDepth));
    waterCol *= mix(vec3(1.0), vec3(0.6, 0.6, 0.76), cloudShadowAt(vWorldPos));
    gl_FragColor = vec4(waterCol * mix(1.0, mix(0.8, 1.0, mData.a), uContactShade), alpha);
    #include <fog_fragment>
  }
`;

export function createDreamWaterMaterial(
  moistureTexture: THREE.DataTexture,
  terrainSpan: number
): { material: THREE.ShaderMaterial; uniforms: DreamWaterUniforms } {
  const uniforms: DreamWaterUniforms = {
    uContactShade: { value: 1 },
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    ...cloudFx,
    uTime: { value: 0 },
    uMoistureMap: { value: moistureTexture },
    uTerrainSpan: { value: terrainSpan },
    uElevated: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.6, -0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xffc8a0) },
    uWindStrength: { value: 0.4 },
    uNightFactor: { value: 0 },
    uMirrorZenith: { value: new THREE.Color(0x0b0c2a) },
    uMirrorHorizon: { value: new THREE.Color(0x3a2a6a) },
    uMirrorStars: { value: 1 },
    uMirrorMoon: { value: new THREE.Color(0xfff0e0) }
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    fog: true,
    transparent: true,
    depthWrite: false
  });

  return { material, uniforms };
}

/** Same water, sharing every animated uniform, for streams on raised terraces. */
export function createRaisedWaterMaterial(base: THREE.ShaderMaterial): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...base.uniforms, uElevated: { value: 1 } },
    vertexShader: base.vertexShader,
    fragmentShader: base.fragmentShader,
    fog: true,
    transparent: true,
    depthWrite: false
  });
}

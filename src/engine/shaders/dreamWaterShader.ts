import * as THREE from 'three';
import { CLOUD_SHADOW_GLSL, cloudFx } from './cloudShadow';
import { WATER_FOLDS, waterLightFx } from './waterLight';

export interface DreamWaterUniforms {
  [uniform: string]: THREE.IUniform;
  uContactShade: { value: number };
  uTime: { value: number };
  uMoistureMap: { value: THREE.DataTexture };
  uFlowMap: { value: THREE.DataTexture };
  uReflectionActive: { value: boolean };
  uReflectionMap: { value: THREE.Texture | null };
  uReflectionVP: { value: THREE.Matrix4 };
  uTerrainSpan: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSunIntensity: { value: number };
  uBloomThreshold: { value: number };
  uWindStrength: { value: number };
  uNightFactor: { value: number };
  uMirrorZenith: { value: THREE.Color };
  uMirrorHorizon: { value: THREE.Color };
  uMirrorStars: { value: number };
  uMirrorMoon: { value: THREE.Color };
}

// The two long waves displace the mesh. Their analytic slopes also seed the
// fragment normal, independent of tessellation and continuous across tiles.
const SWELL = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;
  varying vec3 vWorldPos;
  #ifdef RAISED_STREAM
    varying float vInterior;
  #endif

  const vec2 SWELL_A = vec2(0.82, -1.32);
  const vec2 SWELL_B = vec2(1.43, 0.63);
  vec2 swellPhase(vec2 p) {
    return vec2(dot(p, SWELL_A), dot(p, SWELL_B))
         + sin(uTime * vec2(0.49, 0.37)) * vec2(1.2, 0.9);
  }
  float swellAmplitude() { return 0.004 + 0.006 * uWindStrength; }
`;

const WATER_VERT = /* glsl */ `
  ${SWELL}
  #ifdef RAISED_STREAM
    attribute float aInterior;
  #endif
  #include <fog_pars_vertex>

  void main() {
    #ifdef RAISED_STREAM
      vInterior = aInterior;
    #endif
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    worldPos.y += swellAmplitude() * dot(sin(swellPhase(worldPos.xz)), vec2(1.0, 0.6));
    vWorldPos = worldPos.xyz;
    vec4 mvPosition = viewMatrix * worldPos;
    #include <fog_vertex>
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const WATER_FRAG = /* glsl */ `
  ${SWELL}
  uniform sampler2D uMoistureMap;
  uniform sampler2D uFlowMap;
  #ifndef RAISED_STREAM
    uniform bool uReflectionActive;
    uniform sampler2D uReflectionMap;
    uniform mat4 uReflectionVP;
  #endif
  uniform float uContactShade;
  uniform float uTerrainSpan;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform float uBloomThreshold;
  uniform float uNightFactor;
  uniform vec3 uMirrorZenith;
  uniform vec3 uMirrorHorizon;
  uniform float uMirrorStars;
  uniform vec3 uMirrorMoon;

  #include <fog_pars_fragment>
  ${CLOUD_SHADOW_GLSL}
  ${WATER_FOLDS}

  vec3 surfaceNormal(vec2 p, vec2 ripples, float interior) {
    vec2 slopes = cos(swellPhase(p)) * swellAmplitude();
    vec2 gradient = slopes.x * SWELL_A + slopes.y * 0.6 * SWELL_B;
    gradient += (ripples.x * vec2(0.64, -0.77) + ripples.y * vec2(0.06, -0.58))
              * mix(0.045, 0.115, uWindStrength) * mix(0.5, 1.0, interior);
    return normalize(vec3(-gradient.x, 1.0, -gradient.y));
  }

  // RGB is reflected radiance, alpha measures the coverage of real silhouettes.
  vec4 sampleReflection(vec3 worldPos, vec3 N, vec3 R, vec2 flow, float depth, float wave) {
    vec2 p = worldPos.xz + N.xz * 3.2;
    float veil = csNoise(p * 0.38 + vec2(0.0, uTime * 0.018));
    float horizon = smoothstep(0.08, 0.83, 0.78 - R.y + 0.56 * veil);
    vec3 sky = mix(uMirrorZenith, uMirrorHorizon, horizon);
    #ifndef RAISED_STREAM
      if (uReflectionActive) {
        // Distort in world units so that the ripples stay attached when zooming or turning.
        vec2 shift = N.xz * (0.66 + 0.62 * depth) + flow * wave * (0.016 + 0.025 * uWindStrength);
        vec4 clip = uReflectionVP * vec4(worldPos.x + shift.x, 0.0, worldPos.z + shift.y, 1.0);
        vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
        vec2 edge = min(uv, 1.0 - uv);
        float fade = smoothstep(0.0, 0.018, min(edge.x, edge.y));
        // A short vertical filter softens silhouettes and pulls warm lights into broken ribbons.
        float dy = abs(uReflectionVP[1].y) * (0.038 + 0.055 * uNightFactor) * (1.0 + 0.45 * wave);
        vec2 spread = vec2(0.0, dy);
        vec4 scene = texture2D(uReflectionMap, uv) * 0.50;
        scene += (texture2D(uReflectionMap, uv + spread) + texture2D(uReflectionMap, uv - spread)) * 0.25;
        float coverage = clamp(scene.a, 0.0, 1.0) * fade;
        vec3 radiance = scene.rgb / max(scene.a, 0.08);
        float peak = max(max(radiance.r, radiance.g), radiance.b);
        radiance /= 1.0 + 0.19 * max(peak - 1.0, 0.0);
        return vec4(mix(sky, radiance, coverage), coverage);
      }
    #endif
    return vec4(sky, 0.0);
  }

  // The moon stays in the basin even by day. Break the disc into ribbons
  // and let a few stars appear around it before the rest of the sky lights up.
  vec3 moonlight(vec2 p, vec3 N, float wave, float pixel) {
    vec2 moon = p - vec2(-11.0, 9.2) + N.xz * 4.0;
    float radius = length(moon);
    float disc = 1.0 - smoothstep(0.68, 0.99, radius);
    float halo = exp(-radius * radius * 0.62);
    float silver = smoothstep(-0.25, 0.87, wave);
    vec3 light = uMirrorMoon * (disc * (0.18 + 0.61 * silver) + halo * 0.13);

    vec2 sky = (p + N.xz * 0.48) * 2.25;
    float seed = csHash(floor(sky));
    vec2 offset = (vec2(fract(seed * 13.7), fract(seed * 47.3)) - 0.5) * 0.52;
    float d = length(fract(sky) - 0.5 - offset);
    float star = step(0.942, seed) * (1.0 - smoothstep(0.025, 0.105 + min(pixel, 0.1), d));
    float pulse = 0.65 + 0.35 * sin(uTime * (0.8 + seed) + seed * 192.0);
    float stars = max(uMirrorStars, 0.45 * halo);
    return light + vec3(0.65, 0.86, 1.0) * star * pulse * stars * (0.8 + uBloomThreshold);
  }

  // Both the crest pattern and the light below it travel with the water.
  // Small bounded oscillations keep still pools alive without a net drift.
  vec4 waveLayer(vec2 q, vec2 sway) {
    float current = csNoise(q * 0.83 + sway * 0.17);
    float eddy = csNoise(q * 2.3 - sway.yx * 0.23);
    vec2 phase = vec2(dot(q, vec2(5.2, -6.3)), dot(q, vec2(1.8, -15.8)))
               + vec2(6.5 * current + 0.9 * eddy, 4.3 * eddy + 3.0 * current)
               + sway;
    return vec4(current, eddy, cos(phase));
  }

  // Evaluate the narrow highlights before blending so they stay visible
  // while one set of ripples hands over to the next.
  vec2 glints(vec4 layer, vec2 weights) {
    float crest = smoothstep(0.48, 1.0, dot(layer.zw, weights)) * smoothstep(0.27, 0.78, layer.x);
    float tip = smoothstep(0.62, 1.0, crest * smoothstep(0.21, 0.69, layer.y));
    return vec2(crest, tip);
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float pixel = length(fwidth(p));
    vec2 uv = p / uTerrainSpan + 0.5;
    vec4 field = texture2D(uMoistureMap, uv);
    // Green follows the carved bank (waterline at 0.5). Blue contains the
    // distance from dry land, with a depth floor for dug channels.
    #ifdef RAISED_STREAM
      field.gb = vec2(0.50 + 0.32 * vInterior, 0.39 * vInterior);
    #endif
    if (field.g < 0.40) discard;

    // Two staggered samples reset at zero weight, keeping distortion bounded
    // even after hours of flow around sharp bends. The shore stays in world space.
    vec2 flow = (texture2D(uFlowMap, uv).rg * 255.0 - 128.0) / 127.0;
    float detail = 1.0 - smoothstep(0.055, 0.22, pixel);
    vec2 weights = vec2(0.68, 0.32 * detail);
    vec2 sway = sin(swellPhase(p)) * (1.0 - 0.65 * length(flow));
    float cycle = uTime * 0.25 + dot(p, vec2(0.063, -0.081));
    vec2 age = fract(cycle + vec2(0.0, 0.5)) - 0.5;
    vec2 travel = flow * (1.3 + 0.48 * uWindStrength);
    vec4 waves = waveLayer(p - travel * age.x, sway);
    vec2 highlights = glints(waves, weights);
    if (dot(flow, flow) > 0.0001) {
      vec4 second = waveLayer(p - travel * age.y, sway);
      float blend = smoothstep(0.0, 0.5, abs(age.x));
      waves = mix(waves, second, blend);
      highlights = mix(highlights, glints(second, weights), blend);
    }
    float current = waves.x;
    float eddy = waves.y;
    vec2 ripples = waves.zw * vec2(1.0, detail);
    float wave = dot(waves.zw, weights);

    float waterline = field.g + (eddy - 0.5) * 0.10 + wave * 0.025;
    float interior = smoothstep(0.48, 0.79, waterline);
    float depth = interior * smoothstep(0.0, 0.86, field.b + 0.085 + (current - 0.5) * 0.19);
    vec3 N = surfaceNormal(p, ripples, interior);
    vec3 V = isOrthographic
      ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
      : normalize(cameraPosition - vWorldPos);
    vec3 R = reflect(-V, N);

    // In the shallows light reaches the jade bed. Reds fall away first,
    // leaving a cool, inky blue at the centre of the basin.
    vec3 bed = vec3(0.045, 0.36, 0.32) * mix(vec3(1.0), uSunColor, 0.38);
    vec3 deep = vec3(0.008, 0.021, 0.069);
    vec3 body = mix(deep, bed, exp(-depth * vec3(5.2, 3.85, 2.75)));
    body *= mix(vec3(1.0), vec3(0.21, 0.24, 0.48), uNightFactor);
    float caustic = 1.0 - smoothstep(0.0, 0.15, abs(current + eddy * 0.38 + wave * 0.08 - 0.68));
    body += vec3(0.019, 0.10, 0.095) * caustic * (1.0 - depth * 0.87) * (0.38 + 0.62 * eddy);
    if (uWaterLight) {
      // Refract the bright bed through the flowing normal, keeping deep water dark.
      vec2 bedPoint = p + refract(-V, N, 0.75).xz * (0.08 + depth * 0.52) + N.xz * 0.46;
      float shallows = (1.0 - smoothstep(0.16, 0.72, depth)) * smoothstep(0.47, 0.68, waterline);
      body += uWaterLightTint * waterFolds(bedPoint, pixel) * shallows * 0.17;
    }
    // Cool filaments of nocturnal plankton below the ripples.
    float strand = 1.0 - smoothstep(0.0, 0.13, abs(current + 0.18 * eddy - 0.57));
    body += vec3(0.005, 0.049, 0.085) * strand * strand * uMirrorStars * interior;

    float grazing = 1.0 - clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.045 + 0.88 * pow(grazing, 4.0);
    vec4 reflected = sampleReflection(vWorldPos, N, R, flow, depth, wave);
    float imprint = reflected.a * interior;
    float weight = fresnel * mix(0.52, 1.0, interior);
    weight += imprint * (0.16 + 0.15 * depth + 0.12 * uNightFactor + 0.13 * grazing);
    vec3 col = mix(body, reflected.rgb, min(weight, 0.72));
    // Reflected buildings already carry their own light. Leave glints and moonlight untouched.
    col = mix(col, wanderingLight(col, vWorldPos), 1.0 - imprint * weight);

    // Broad pastel sheen with sparse HDR tips. Even with the orthographic
    // view facing away from the sun, a few crests catch the horizon light.
    float specular = pow(max(dot(N, normalize(uSunDir + V)), 0.0), 96.0);
    highlights *= interior * (1.0 - 0.68 * imprint);
    vec3 sheen = mix(uSunColor, uMirrorMoon, uNightFactor);
    col += sheen * (0.12 * highlights.x + 0.19 * specular) * uSunIntensity * 0.4;
    col += mix(sheen, vec3(1.0, 0.88, 0.86), 0.35) * highlights.y * (0.42 + 1.25 * uBloomThreshold);
    col += moonlight(p, N, wave, pixel) * interior * (1.0 - 0.88 * imprint);

    // A broken wash inside the bank, fading out into the actual terrain.
    float wash = 1.0 - smoothstep(0.0, 0.095, abs(waterline - 0.61));
    col += mix(vec3(0.12, 0.40, 0.36), uMirrorMoon, 0.28) * wash * smoothstep(0.36, 0.96, current) * 0.65;
    float alpha = smoothstep(0.46, 0.66, waterline);
    #ifdef RAISED_STREAM
      alpha = mix(0.72, 1.0, alpha);
    #endif
    col *= mix(vec3(1.0), vec3(0.6, 0.6, 0.76), cloudShadowAt(vWorldPos));
    col *= mix(1.0, mix(0.8, 1.0, field.a), uContactShade);
    gl_FragColor = vec4(col, alpha);
    #include <fog_fragment>
  }
`;

export function createDreamWaterMaterial(
  moistureTexture: THREE.DataTexture,
  terrainSpan: number
): { material: THREE.ShaderMaterial; uniforms: DreamWaterUniforms } {
  const flowMap = new THREE.DataTexture(new Uint8Array(terrainSpan * terrainSpan * 2), terrainSpan, terrainSpan, THREE.RGFormat);
  flowMap.minFilter = flowMap.magFilter = THREE.LinearFilter;
  const uniforms: DreamWaterUniforms = {
    uContactShade: { value: 1 },
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    ...cloudFx,
    uWaterLight: waterLightFx.uWaterLight,
    uWaterLightTint: waterLightFx.uWaterLightTint,
    uWaterLightTime: waterLightFx.uWaterLightTime,
    uTime: { value: 0 },
    uMoistureMap: { value: moistureTexture },
    uFlowMap: { value: flowMap },
    uReflectionActive: { value: false },
    uReflectionMap: { value: null },
    uReflectionVP: { value: new THREE.Matrix4() },
    uTerrainSpan: { value: terrainSpan },
    uSunIntensity: { value: 2.6 },
    uBloomThreshold: { value: 1.05 },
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
    defines: { RAISED_STREAM: 1 },
    uniforms: base.uniforms,
    vertexShader: base.vertexShader,
    fragmentShader: base.fragmentShader,
    fog: true,
    transparent: true,
    depthWrite: false
  });
}

import * as THREE from 'three';

export const waterLightFx = {
  // Raised ornamental pools mirror their own architecture above river level.
  uLocalReflections: { value: true },
  uWaterLight: { value: false },
  uWaterLightMap: { value: null as THREE.DataTexture | null },
  uWaterLightSpan: { value: 1 },
  uWaterLightTime: { value: 0 },
  uWaterLightTint: { value: new THREE.Color() }
};

// Two slow, crossing wave fronts concentrate the light in narrow, moving folds.
// World units and the phase are shared by the shallow bed and nearby masonry.
export const WATER_FOLDS = /* glsl */ `
  uniform bool uWaterLight;
  uniform vec3 uWaterLightTint;
  uniform float uWaterLightTime;
  float waterFolds(vec2 p, float pixel) {
    float t = uWaterLightTime;
    vec2 q = p * 5.3;
    q += sin(q.yx * 0.73 + vec2(t, -0.83 * t)) * 0.87;
    vec2 wave = sin(q + 0.64 * sin(q.yx * 1.43 - t * 0.57) + vec2(-t, t) * 0.48);
    float focus = abs(wave.x + wave.y * 0.85 + sin(dot(q, vec2(0.62, -0.84)) + t) * 0.52);
    float blur = min(0.55, pixel * 4.2);
    float ribbon = 1.0 - smoothstep(0.025, 0.20 + blur, focus);
    return (0.24 * exp(-2.8 * focus) + ribbon * 0.76) / (1.0 + 5.0 * blur);
  }
`;

const LIGHT_GLSL = /* glsl */ `
  ${WATER_FOLDS}
  uniform sampler2D uWaterLightMap;
  uniform float uWaterLightSpan;
  vec3 bouncedWaterLight(vec3 p, vec3 N, bool terrain) {
    vec4 field = texture2D(uWaterLightMap, p.xz / uWaterLightSpan + 0.5);
    float pixel = length(fwidth(p));
    if (field.a < 0.12) return vec3(0.0);
    float h = p.y - 2.0 * field.b / field.a;
    float reach = smoothstep(-0.15, 0.0, h) * (1.0 - smoothstep(0.18, 1.13, h));
    vec2 toward = (field.rg * 255.0 - 128.0) / 127.0;
    float above = 1.0 - smoothstep(0.0, 0.82, length(toward));
    // Only the water-facing side catches the light. Bridge soffits receive it
    // directly from beneath, upward-facing roofs and the back of a wall do not.
    float facing = max(above, smoothstep(0.0, 0.75, dot(N.xz, toward)));
    float wall = facing * (1.0 - smoothstep(0.12, 0.68, N.y));
    float bank = terrain ? smoothstep(0.12, 0.75, N.y) * (1.0 - smoothstep(0.02, 0.32, h)) : 0.0;
    float strength = reach * smoothstep(0.14, 0.95, field.a) * (wall + 0.38 * bank);
    if (strength < 0.001) return vec3(0.0);
    vec2 projected = p.xz + vec2(0.74, -1.03) * h;
    float lace = waterFolds(projected, pixel);
    return uWaterLightTint * strength * (0.074 + 0.34 * lace);
  }
`;

/** Insert before the physical shader combines diffuse and specular light. */
export function addWaterLight(fragment: string, position: string, terrain = false): string {
  return fragment
    .replace('#include <common>', '#include <common>\n' + LIGHT_GLSL)
    .replace('#include <transmission_fragment>', /* glsl */ `
      if (uWaterLight) {
        vec3 receiver = inverseTransformDirection(normal, viewMatrix);
        totalDiffuse += bouncedWaterLight(${position}, receiver, ${terrain}) * (0.42 + 0.58 * diffuseColor.rgb);
      }
      #include <transmission_fragment>`);
}

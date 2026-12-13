import * as THREE from 'three';

export const indirectFx = {
  uIndirectLight: { value: false },
  // Shared by the meadow material and the surfaces receiving its reflected light.
  uSoftMeadow: { value: true },
  uDreamLawn: { value: true },
  uLightBalance: { value: true },
  uBounceMap: { value: null as THREE.DataTexture | null },
  uBounceSpan: { value: 1 },
  uBounceNight: { value: 0 }
};

const BOUNCE_GLSL = /* glsl */ `
  uniform bool uIndirectLight;
  uniform bool uSoftMeadow;
  uniform bool uDreamLawn;
  uniform bool uLightBalance;
  uniform sampler2D uBounceMap;
  uniform float uBounceSpan;
  uniform float uBounceNight;

  vec3 localBounce(vec3 p, vec3 N, vec3 direct, vec3 albedo) {
    // Sample out from the receiver so the two sides of a wall see different colours.
    vec2 uv = clamp((p.xz + 0.30 * N.xz) / uBounceSpan + 0.5, 0.005, 0.995);
    uv.y *= 0.5;
    vec4 light = texture2D(uBounceMap, uv);
    vec4 field = texture2D(uBounceMap, uv + vec2(0.0, 0.5));
    float peak = max(light.r, max(light.g, light.b));
    vec3 height = 4.0 * field.rga / max(vec3(peak, light.a, field.b), vec3(0.025));
    float h = p.y - height.x;
    float up = smoothstep(0.1, 0.85, N.y);
    float side = 1.0 - up;
    // Keep upward-facing roofs dark, but let the undersides of galleries catch colour.
    float wall = smoothstep(-0.43, -0.07, h) * (1.0 - smoothstep(0.08, mix(0.90, 0.36, up), h));
    float grass = field.b * side * (1.0 - smoothstep(0.04, 0.53, abs(p.y - height.z)));
    float window = light.a * (1.0 - smoothstep(0.14, 0.86, abs(p.y - height.y + 0.09)));
    window *= 1.0 - up * smoothstep(-0.04, 0.15, p.y - height.y);

    // In shadow the reflected hue is easier to see. Reduce neutral fill from
    // pale plaster and let warm windows take over as the sky fades.
    float shade = 1.0 / (1.0 + 2.8 * dot(direct, vec3(0.3, 0.58, 0.12)));
    vec3 tint = max(vec3(0.0), light.rgb - 0.58 * min(light.r, min(light.g, light.b)));
    vec3 grassTint = (uDreamLawn || uSoftMeadow) && !uLightBalance ? vec3(0.026, 0.068, 0.042) : vec3(0.022, 0.068, 0.013);
    vec3 bounce = 0.16 * tint * wall + grassTint * grass;
    bounce *= (0.50 + 0.50 * shade) * (1.0 - 0.91 * uBounceNight);
    bounce += vec3(0.17, 0.064, 0.026) * window * smoothstep(0.05, 0.92, uBounceNight);
    return bounce * (0.34 + 0.66 * albedo);
  }
`;

export function addIndirectLight(fragment: string, position: string): string {
  return fragment
    .replace('#include <common>', '#include <common>\n' + BOUNCE_GLSL)
    .replace('#include <transmission_fragment>', /* glsl */ `
      if (uIndirectLight) {
        totalDiffuse += localBounce(${position}, inverseTransformDirection(normal, viewMatrix),
          reflectedLight.directDiffuse, diffuseColor.rgb);
      }
      #include <transmission_fragment>`);
}

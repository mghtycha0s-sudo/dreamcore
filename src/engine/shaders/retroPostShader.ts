import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export interface RetroDitherUniforms {
  [uniform: string]: THREE.IUniform;
  tDiffuse: { value: THREE.Texture | null };
  uPixelSize: { value: number };
  uDitherStrength: { value: number };
  uColorLevels: { value: number };
  uPaletteWarmth: { value: number };
}

const RETRO_DITHER_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// 4x4 Ordered Bayer Dithering + Warm Earthy Ancient-Egypt Palette Grading + Soft Color Quantization
const RETRO_DITHER_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uPixelSize;
  uniform float uDitherStrength;
  uniform float uColorLevels;
  uniform float uPaletteWarmth;

  varying vec2 vUv;

  float bayer4x4(ivec2 p) {
    int x = p.x & 3;
    int y = p.y & 3;
    int idx = y * 4 + x;
    if (idx == 0)  return  0.0 / 16.0 - 0.5;
    if (idx == 1)  return  8.0 / 16.0 - 0.5;
    if (idx == 2)  return  2.0 / 16.0 - 0.5;
    if (idx == 3)  return 10.0 / 16.0 - 0.5;
    if (idx == 4)  return 12.0 / 16.0 - 0.5;
    if (idx == 5)  return  4.0 / 16.0 - 0.5;
    if (idx == 6)  return 14.0 / 16.0 - 0.5;
    if (idx == 7)  return  6.0 / 16.0 - 0.5;
    if (idx == 8)  return  3.0 / 16.0 - 0.5;
    if (idx == 9)  return 11.0 / 16.0 - 0.5;
    if (idx == 10) return  1.0 / 16.0 - 0.5;
    if (idx == 11) return  9.0 / 16.0 - 0.5;
    if (idx == 12) return 15.0 / 16.0 - 0.5;
    if (idx == 13) return  7.0 / 16.0 - 0.5;
    if (idx == 14) return 13.0 / 16.0 - 0.5;
    return 5.0 / 16.0 - 0.5;
  }

  vec3 applyEarthyPaletteGrade(vec3 col, float strength) {
    float luma = dot(col, vec3(0.299, 0.587, 0.114));

    // Gently desaturate oversaturated digital greens/cyans toward muted olive & dusty Nile teal
    vec3 muted = mix(vec3(luma), col, 0.86);

    // Warm sunlit ochre tint in mid/highlights, subtle sepia-indigo richness in shadows
    vec3 shadowTint = vec3(0.95, 0.91, 0.94);
    vec3 highlightTint = vec3(1.03, 0.99, 0.91);
    vec3 graded = vec3(0.036, 0.024, 0.017) * (1.0 - smoothstep(0.02, 0.32, luma)) + muted * mix(shadowTint, highlightTint, smoothstep(0.15, 0.82, luma));

    return clamp(mix(col, graded, strength), 0.0, 1.0);
  }

  void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    vec3 col = applyEarthyPaletteGrade(texel.rgb, uPaletteWarmth);

    // Align 4x4 Bayer cell to the pixelated macro-grid so every retro pixel has a crisp uniform tone
    ivec2 macroCoord = ivec2(floor(gl_FragCoord.xy / max(1.0, uPixelSize)));
    float dither = bayer4x4(macroCoord) * uDitherStrength;

    vec3 dithered = clamp(col + vec3(dither), 0.0, 1.0);
    vec3 quantized = floor(dithered * uColorLevels + 0.5) / uColorLevels;

    gl_FragColor = vec4(quantized, texel.a);
  }
`;

export function createRetroDitherPass(): {
  pass: ShaderPass;
  uniforms: RetroDitherUniforms;
} {
  const uniforms: RetroDitherUniforms = {
    tDiffuse: { value: null },
    uPixelSize: { value: 2.0 },
    uDitherStrength: { value: 0.016 },
    uColorLevels: { value: 40.0 },
    uPaletteWarmth: { value: 0.45 }
  };

  const shader = {
    uniforms,
    vertexShader: RETRO_DITHER_VERT,
    fragmentShader: RETRO_DITHER_FRAG
  };

  const pass = new ShaderPass(shader);
  return { pass, uniforms: pass.uniforms as RetroDitherUniforms };
}

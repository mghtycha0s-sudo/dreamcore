import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { filmGlowFx } from './filmGlow';
import type { Prisma } from '../Prisma';
import { PRISMA_GRADE } from './prismaGrade';
import { PRISMA_TRAILS } from './prismaTrails';

export interface DreamGradeUniforms {
  [uniform: string]: THREE.IUniform;
  tDiffuse: { value: THREE.Texture | null };
  uTime: { value: number };
  uAspect: { value: number };
  uAberration: { value: number };
  uTexel: { value: THREE.Vector2 };
  uTiltShift: { value: number };
  uTint: { value: THREE.Color };
  uVignette: { value: number };
  uGrain: { value: number };
  /** Split toning: shadows lean violet, highlights lean rosy peach (0 = off). */
  uSplitTone: { value: number };
  uShadowTint: { value: THREE.Color };
  uHighlightTint: { value: THREE.Color };
  uPrismLight: { value: number };
  uWavePixels: { value: number };
}

/** Map a screen pointer to the scene sample under it. Mirrors the sceneUv calculation below. */
export function wavePointerNdc(screen: THREE.Vector2, grade: DreamGradeUniforms, target: THREE.Vector2): void {
  target.copy(screen);
  const pixels = grade.uWavePixels.value;
  if (!pixels) return;
  const x = screen.x * 0.5 * grade.uAspect.value;
  const y = screen.y * 0.5;
  const t = grade.uTime.value;
  const swell = Math.sin(3.2 * x + 8.6 * y - 0.51 * t);
  const drift = Math.sin(7.5 * x - 2.6 * y + 0.43 * t + 0.45 * swell);
  const border = 0.5 * (1 - Math.max(Math.abs(screen.x), Math.abs(screen.y)));
  const scale = 2 * pixels * THREE.MathUtils.smoothstep(border, 0, 0.04);
  target.x += (0.82 * swell - 0.20 * drift) * scale * grade.uTexel.value.x;
  target.y += (0.26 * swell + 0.54 * drift) * scale * grade.uTexel.value.y;
}

/**
 * Final linear-space grade before tone mapping: tilt-shift soft focus above and below
 * a crisp middle band, faint chromatic fringing at the outer edge, a gentle mood tint,
 * a soft vignette and fine film grain.
 */
const GRADE_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uTime;
  uniform float uAspect;
  uniform float uAberration;
  uniform vec2 uTexel;
  uniform float uTiltShift;
  uniform vec3 uTint;
  uniform float uVignette;
  uniform float uGrain;
  uniform float uSplitTone;
  uniform vec3 uShadowTint;
  uniform vec3 uHighlightTint;
  uniform float uPrismLight;
  uniform float uWavePixels;
  uniform bool uFilmGlow;
  varying vec2 vUv;

  ${PRISMA_GRADE}
  ${PRISMA_TRAILS}

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

  float paleHighlight(vec3 color) {
    float brightest = max(max(color.r, color.g), color.b);
    float darkest = min(min(color.r, color.g), color.b);
    return smoothstep(0.31, 1.0, brightest) * smoothstep(0.40, 0.82, darkest / max(brightest, 0.001));
  }

  vec3 filmLight(vec3 color) {
    float peak = max(color.r, max(color.g, color.b));
    // A continuous shoulder below ACES. Scale all channels together to keep
    // the hue of bright glass, portals and water without clipping their cores.
    float excess = max(peak - 0.85, 0.0);
    float compressed = excess / (1.0 + excess * 0.46);
    return color * (1.0 - (excess - compressed) / max(peak, 0.001));
  }

  void main() {
    vec2 c = vUv - 0.5;
    vec2 sceneUv = vUv;
    if (uWavePixels > 0.0) {
      // Move all scene samples together. Taper at the frame to avoid stretching edge pixels.
      vec2 p = c * vec2(uAspect, 1.0);
      float swell = sin(dot(p, vec2(3.2, 8.6)) - uTime * 0.51);
      float drift = sin(dot(p, vec2(7.5, -2.6)) + uTime * 0.43 + 0.45 * swell);
      vec2 wave = vec2(0.82 * swell - 0.20 * drift, 0.26 * swell + 0.54 * drift);
      float border = 0.5 - max(abs(c.x), abs(c.y));
      sceneUv += wave * uTexel * uWavePixels * smoothstep(0.0, 0.04, border);
    }
    // Lens-like colour fringing that only appears towards the frame edge
    float edge = smoothstep(0.25, 0.75, length(c * vec2(uAspect, 1.0)));
    vec2 shift = c * uAberration * edge;
    vec4 src = texture2D(tDiffuse, sceneUv);
    vec3 col = vec3(texture2D(tDiffuse, sceneUv + shift).r, src.g, texture2D(tDiffuse, sceneUv - shift).b);

    // Tilt-shift: a sharp horizontal band through the middle, soft focus above and below,
    // which is what makes the island read as a tabletop miniature.
    // Gentle at the top (the far side of the island must stay readable), a bit more below.
    float dy = vUv.y - 0.5;
    float blur = (dy > 0.0 ? smoothstep(0.3, 0.62, dy) * 0.4 : smoothstep(0.22, 0.58, -dy) * 0.7) * uTiltShift;
    if (blur > 0.01) {
      vec3 acc = vec3(0.0);
      for (int i = 0; i < 16; i++) {
        float fi = float(i);
        float a = fi * 2.39996;
        float r = sqrt((fi + 0.5) / 16.0);
        acc += texture2D(tDiffuse, sceneUv + vec2(cos(a), sin(a)) * r * blur * uTexel * 6.0).rgb;
      }
      col = mix(col, acc / 16.0, smoothstep(0.0, 0.5, blur));
    }
    // Dream colours: violet in the shadows, rosy peach in the lights
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    float lum = dot(col, LUMA);
    float lows = 1.0 - smoothstep(0.05, 0.9, lum);
    float highs = smoothstep(0.25, 1.3, lum);
    col *= mix(vec3(1.0), uShadowTint, lows * uSplitTone);
    col *= mix(vec3(1.0), uHighlightTint, highs * uSplitTone);

    if (uPrismLight > 0.0) {
      vec2 p = c * vec2(uAspect, 1.0);
      float phase = p.x * 7.3 + p.y * 5.2 + sin(p.y * 7.0 - uTime * 0.14) * 1.3 + uTime * 0.17;
      vec3 spectrum = 0.5 + 0.5 * cos(phase + vec3(0.0, 2.0944, 4.1888));
      vec2 direction = vec2(cos(phase * 0.6), sin(phase * 0.6)) * uTexel * 3.2;
      // Separate highlight channels on both sides of their source. White stays luminous at its centre.
      vec3 bleed = vec3(
        paleHighlight(texture2D(tDiffuse, sceneUv + direction).rgb),
        paleHighlight(texture2D(tDiffuse, sceneUv + vec2(-direction.y, direction.x)).rgb),
        paleHighlight(texture2D(tDiffuse, sceneUv - direction).rgb)
      );
      float highlight = paleHighlight(src.rgb);
      vec3 fringe = max(bleed - highlight, 0.0);
      col *= 1.0 + uPrismLight * (spectrum - 0.5) * (0.12 + 0.12 * highlight);
      col += uPrismLight * (bleed * (0.012 + 0.052 * spectrum) + fringe * (0.085 + 0.085 * spectrum));
    }

    col *= uTint;
    if (uPrisma > 0.0) col = prismaGrade(col, src.rgb, sceneUv);
    if (uPrismaTrails > 0.0) col = prismaAfterimages(col, sceneUv);
    if (uFilmGlow) col = filmLight(col);

    vec2 v = c * vec2(uAspect, 1.0);
    col *= 1.0 - uVignette * smoothstep(0.35, 1.05, length(v));
    col += (hash(vUv * 731.0 + fract(uTime) * 17.0) - 0.5) * uGrain;
    gl_FragColor = vec4(max(col, 0.0), uFilmGlow ? 1.0 : src.a);
  }
`;

export function createDreamGradePass(prisma: Prisma['uniforms']): { pass: ShaderPass; uniforms: DreamGradeUniforms } {
  const uniforms: DreamGradeUniforms = {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uAberration: { value: 0.0032 },
    uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
    uTiltShift: { value: 1.0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uVignette: { value: 0.35 },
    uGrain: { value: 0.008 },
    uSplitTone: { value: 1 },
    uShadowTint: { value: new THREE.Color(0.88, 0.8, 1.2) },
    uHighlightTint: { value: new THREE.Color(1.12, 0.96, 0.95) },
    uPrismLight: { value: 0 },
    uWavePixels: { value: 0 }
  };
  const pass = new ShaderPass({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: GRADE_FRAG
  });
  // ShaderPass clones uniforms. Link the same ones as the emitting materials.
  pass.uniforms.uFilmGlow = filmGlowFx.uFilmGlow;
  Object.assign(pass.uniforms, prisma);
  return { pass, uniforms: pass.uniforms as DreamGradeUniforms };
}

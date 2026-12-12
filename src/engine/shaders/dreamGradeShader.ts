import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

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
  /** Soft light shafts across the frame, travelling in uRayDir (screen space). */
  uRays: { value: number };
  uRayDir: { value: THREE.Vector2 };
  uRayColor: { value: THREE.Color };
  uPrismLight: { value: number };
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
  uniform float uRays;
  uniform vec2 uRayDir;
  uniform vec3 uRayColor;
  uniform float uPrismLight;
  varying vec2 vUv;

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise1(float x) {
    float i = floor(x), f = fract(x);
    return mix(hash(vec2(i, 3.7)), hash(vec2(i + 1.0, 3.7)), f * f * (3.0 - 2.0 * f));
  }

  float paleHighlight(vec3 color) {
    float brightest = max(max(color.r, color.g), color.b);
    float darkest = min(min(color.r, color.g), color.b);
    return smoothstep(0.31, 1.0, brightest) * smoothstep(0.40, 0.82, darkest / max(brightest, 0.001));
  }

  void main() {
    vec2 c = vUv - 0.5;
    // Lens-like colour fringing that only appears towards the frame edge
    float edge = smoothstep(0.25, 0.75, length(c * vec2(uAspect, 1.0)));
    vec2 shift = c * uAberration * edge;
    vec4 src = texture2D(tDiffuse, vUv);
    vec3 col = vec3(texture2D(tDiffuse, vUv + shift).r, src.g, texture2D(tDiffuse, vUv - shift).b);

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
        acc += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * blur * uTexel * 6.0).rgb;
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

    // Light shafts: soft bands along the light's screen direction, strongest on the sun's side
    if (uRays > 0.0005) {
      vec2 p = c * vec2(uAspect, 1.0);
      vec2 d = uRayDir;
      float across = dot(p, vec2(-d.y, d.x));
      float along = dot(p, d);
      float bands = smoothstep(0.32, 0.82, noise1(across * 5.0 + uTime * 0.035))
                  * (0.55 + 0.45 * noise1(across * 14.0 - uTime * 0.05 + 7.3));
      float fall = 1.0 - smoothstep(-0.75, 0.85, along);
      col += uRayColor * bands * fall * uRays * (0.4 + 0.6 * smoothstep(0.0, 0.8, lum));
    }

    if (uPrismLight > 0.0) {
      vec2 p = c * vec2(uAspect, 1.0);
      float phase = p.x * 7.3 + p.y * 5.2 + sin(p.y * 7.0 - uTime * 0.14) * 1.3 + uTime * 0.17;
      vec3 spectrum = 0.5 + 0.5 * cos(phase + vec3(0.0, 2.0944, 4.1888));
      vec2 direction = vec2(cos(phase * 0.6), sin(phase * 0.6)) * uTexel * 3.2;
      // Separate highlight channels on both sides of their source. White stays luminous at its centre.
      vec3 bleed = vec3(
        paleHighlight(texture2D(tDiffuse, vUv + direction).rgb),
        paleHighlight(texture2D(tDiffuse, vUv + vec2(-direction.y, direction.x)).rgb),
        paleHighlight(texture2D(tDiffuse, vUv - direction).rgb)
      );
      float highlight = paleHighlight(src.rgb);
      vec3 fringe = max(bleed - highlight, 0.0);
      col *= 1.0 + uPrismLight * (spectrum - 0.5) * (0.12 + 0.12 * highlight);
      col += uPrismLight * (bleed * (0.012 + 0.052 * spectrum) + fringe * (0.085 + 0.085 * spectrum));
    }

    col *= uTint;

    vec2 v = c * vec2(uAspect, 1.0);
    col *= 1.0 - uVignette * smoothstep(0.35, 1.05, length(v));
    col += (hash(vUv * 731.0 + fract(uTime) * 17.0) - 0.5) * uGrain;
    gl_FragColor = vec4(max(col, 0.0), src.a);
  }
`;

export function createDreamGradePass(): { pass: ShaderPass; uniforms: DreamGradeUniforms } {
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
    uRays: { value: 0 },
    uRayDir: { value: new THREE.Vector2(0.7, -0.7) },
    uRayColor: { value: new THREE.Color(1, 0.9, 0.8) },
    uPrismLight: { value: 0 }
  };
  const pass = new ShaderPass({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: GRADE_FRAG
  });
  // ShaderPass clones uniforms; expose the live ones.
  return { pass, uniforms: pass.uniforms as DreamGradeUniforms };
}

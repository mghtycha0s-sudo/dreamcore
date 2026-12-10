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
  varying vec2 vUv;

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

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
    uGrain: { value: 0.008 }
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

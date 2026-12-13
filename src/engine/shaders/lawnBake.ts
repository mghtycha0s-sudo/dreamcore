import * as THREE from 'three';

/** Value noise of the meadow. Shared by the terrain shader and the bake below, so both see the same numbers. */
export const LAWN_NOISE_GLSL = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = rot * p * 2.04 + vec2(17.1, 31.7); a *= 0.5; }
    return v;
  }

  float fbm2(vec2 p) {
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    float v = 0.64 * vnoise(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    return v + 0.36 * vnoise(p);
  }
`;

/** Broad patterns (features of a tile and more): about 10 texels per tile. */
const BROAD_SIZE = 512;
/** Fine patterns: about 39 texels per tile, mipmapped for the zoomed-out view. */
const FINE_SIZE = 2048;

/**
 * The patterns of the Traumrasen that never move, computed once on the GPU. Both
 * textures map one to one onto the whole terrain, so nothing in them ever repeats.
 * Wind, sheen, light and the finest blades stay live in the terrain shader.
 */
export class LawnPatterns {
  /** R: broad swell. G: broad hollow. B: resting lay angle. A: flower clusters. */
  private readonly broad: THREE.WebGLRenderTarget;
  /** R: detail fbm. GB: fibre warp. A: flower sub-pattern. */
  private readonly fine: THREE.WebGLRenderTarget;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly span: number) {
    // The lay angle leaves 0..1 and turns the fibre grid far from the origin: keep full floats.
    this.broad = new THREE.WebGLRenderTarget(BROAD_SIZE, BROAD_SIZE, {
      type: renderer.extensions.has('OES_texture_float_linear') ? THREE.FloatType : THREE.HalfFloatType,
      depthBuffer: false
    });
    this.fine = new THREE.WebGLRenderTarget(FINE_SIZE, FINE_SIZE, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter
    });
    this.fine.texture.anisotropy = 4;
    this.bake();
  }

  get broadTexture(): THREE.Texture {
    return this.broad.texture;
  }

  get fineTexture(): THREE.Texture {
    return this.fine.texture;
  }

  /** Runs again only after a lost WebGL context, which empties render targets. */
  bake(): void {
    const material = new THREE.ShaderMaterial({
      blending: THREE.NoBlending, // all four channels are data
      depthTest: false,
      depthWrite: false,
      uniforms: { uSpan: { value: this.span }, uFine: { value: false } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uSpan;
        uniform bool uFine;
        varying vec2 vUv;
        ${LAWN_NOISE_GLSL}
        void main() {
          // The plane lies flat: its texture rows run along world z.
          vec2 pos = (vUv - 0.5) * uSpan;
          if (uFine) {
            gl_FragColor = vec4(
              fbm(pos * 0.9 + vec2(5.2, -3.1)),
              vnoise(pos * 3.6),
              vnoise(pos * 3.6 + 19.3),
              vnoise(pos * 1.18 + vec2(3.7, -4.8)));
          } else {
            gl_FragColor = vec4(
              fbm2(pos * 0.044 + vec2(3.1, -2.4)),
              fbm2(pos * 0.032 + vec2(-6.7, 4.9)),
              (vnoise(pos * 0.085 + vec2(4.2, -1.9)) - 0.5) * 3.4 + (vnoise(pos * 0.19 - vec2(2.7, 5.1)) - 0.5) * 1.1,
              fbm2(pos * 0.36 + vec2(-9.4, 6.2)));
          }
        }
      `
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const previous = this.renderer.getRenderTarget();
    for (const [target, fine] of [[this.broad, false], [this.fine, true]] as const) {
      material.uniforms.uFine.value = fine;
      this.renderer.setRenderTarget(target);
      this.renderer.render(quad, camera);
    }
    this.renderer.setRenderTarget(previous);
    quad.geometry.dispose();
    material.dispose();
  }

  dispose(): void {
    this.broad.dispose();
    this.fine.dispose();
  }
}

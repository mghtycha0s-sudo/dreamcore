import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
import { filmGlowFx } from './filmGlow';
import type { Prisma } from '../Prisma';
import { PRISMA_UNIFORMS } from './prismaGrade';

export class DreamBloomPass extends UnrealBloomPass {
  constructor(resolution: Vector2, strength: number, radius: number, threshold: number, prisma: Prisma['uniforms']) {
    super(resolution, strength, radius, threshold);
    // Keep invalid HDR texels out of the blur. Even one can spread across
    // several hundred pixels in the coarsest bloom level.
    const material = this.materialHighPassFilter;
    material.uniforms.uFilmGlow = filmGlowFx.uFilmGlow;
    material.uniforms.uOrdinaryBloom = { value: 0 };
    material.fragmentShader = 'uniform bool uFilmGlow;\nuniform float uOrdinaryBloom;\n' + material.fragmentShader.replace(
      'vec4 texel = texture2D( tDiffuse, vUv );',
      /* glsl */ `vec4 texel = texture2D( tDiffuse, vUv );
      // NaN and infinity have all exponent bits set. Check the bits so shader
      // compilers cannot optimize the test away under finite-math assumptions.
      uvec4 exponent = floatBitsToUint(texel) & uvec4(0x7f800000u);
      if (any(equal(exponent, uvec4(0x7f800000u)))) {
        gl_FragColor = vec4(0.0);
        return;
      }
      texel.rgb = clamp(texel.rgb, 0.0, 64.0);
      if (uFilmGlow) {
        // The inverse mask survives the half-resolution downsample, even for
        // windows smaller than a texel. Keep a softer path for unmarked glints.
        float source = clamp(1.0 - texel.a, 0.0, 1.0);
        float brightness = luminance(texel.rgb);
        float ordinary = smoothstep(luminosityThreshold, luminosityThreshold + 0.38, brightness);
        float peak = max(texel.r, max(texel.g, texel.b));
        vec3 soft = texel.rgb / (0.50 + 0.68 * peak);
        float energy = 2.45 * sqrt(source) + uOrdinaryBloom * ordinary;
        gl_FragColor = vec4(soft * energy, 1.0);
        return;
      }`
    );
    // Reuse the blurred light at three scales. Spread the smallest highlights
    // sideways at half resolution, before the final grade distorts the image.
    const composite = this.compositeMaterial;
    Object.assign(composite.uniforms, filmGlowFx, prisma);
    composite.fragmentShader = /* glsl */ `
      ${PRISMA_UNIFORMS}
      uniform bool uFilmGlow;
      uniform float uFilmNight;
      vec3 wings(sampler2D map, vec2 uv, vec2 spread) {
        return texture2D(map, uv + spread).rgb + texture2D(map, uv - spread).rgb;
      }
    ` + composite.fragmentShader.replace('void main() {', /* glsl */ `void main() {
      if (uFilmGlow) {
        vec2 dx = vec2(1.0 / float(textureSize(blurTexture1, 0).x), 0.0);
        vec3 core = texture2D(blurTexture1, vUv).rgb;
        vec3 halo = texture2D(blurTexture2, vUv).rgb;
        vec3 haze = texture2D(blurTexture3, vUv).rgb;
        vec3 flare = 0.32 * wings(blurTexture1, vUv, dx * 2.0)
                   + 0.22 * wings(blurTexture1, vUv, dx * 4.5)
                   + 0.16 * wings(blurTexture2, vUv, dx * 8.0);
        vec3 glow = (0.62 * core + flare) * vec3(1.0, 0.79, 0.77)
                  + (0.90 * halo + 0.72 * haze) * vec3(1.0, 0.42, 0.68);
        if (uPrisma > 0.0) {
          // Separate the warm inner light from its cooler, wider shell using
          // the existing blur levels. Keep the same peak limiter below.
          vec3 inner = mix(vec3(1.0), uPrismaLight, 0.72);
          vec3 outer = mix(uPrismaShade, uPrismaPearl, 0.64 + 0.22 * sin(uPrismaPhase));
          vec3 opal = (0.60 * core + flare) * inner + halo * uPrismaPearl + haze * outer * 1.35;
          glow = mix(glow, opal, uPrisma);
        }
        // Keep the soft fringe around a single window, but cap the combined
        // light of whole facades and the large, hot cores of the portals.
        float peak = max(glow.r, max(glow.g, glow.b));
        glow *= mix(1.30, 0.88, uFilmNight) / (1.0 + 1.95 * peak);
        gl_FragColor = vec4(glow, 1.0);
        return;
      }`);
  }

  override render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget,
                  deltaTime: number, maskActive: boolean): void {
    // The film composite samples only the first three levels. Restore the full
    // count for resizing and for the original bloom after switching back.
    const levels = this.nMips;
    if (filmGlowFx.uFilmGlow.value) {
      this.materialHighPassFilter.uniforms.uOrdinaryBloom.value = this.strength;
      this.nMips = 3;
    }
    try {
      super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    } finally {
      this.nMips = levels;
    }
  }

  override dispose(): void {
    this.materialHighPassFilter.dispose();
    super.dispose();
  }
}

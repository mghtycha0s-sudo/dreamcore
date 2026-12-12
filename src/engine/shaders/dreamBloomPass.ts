import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Vector2 } from 'three';

export class DreamBloomPass extends UnrealBloomPass {
  constructor(resolution: Vector2, strength: number, radius: number, threshold: number) {
    super(resolution, strength, radius, threshold);
    // Keep invalid HDR texels out of the blur. Even one can spread across
    // several hundred pixels in the coarsest bloom level.
    const material = this.materialHighPassFilter;
    material.fragmentShader = material.fragmentShader.replace(
      'vec4 texel = texture2D( tDiffuse, vUv );',
      /* glsl */ `vec4 texel = texture2D( tDiffuse, vUv );
      // NaN and infinity have all exponent bits set. Check the bits so shader
      // compilers cannot optimize the test away under finite-math assumptions.
      uvec4 exponent = floatBitsToUint(texel) & uvec4(0x7f800000u);
      if (any(equal(exponent, uvec4(0x7f800000u)))) {
        gl_FragColor = vec4(0.0);
        return;
      }
      texel.rgb = clamp(texel.rgb, 0.0, 64.0);`
    );
  }
}

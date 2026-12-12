import type { WebGLProgramParametersWithUniforms } from 'three';

// Active only inside the main composer. The reflection target and transparent
// design thumbnails need alpha for coverage.
export const filmGlowFx = {
  uFilmGlow: { value: false },
  uFilmNight: { value: 0 }
};

/** Opaque scene pixels normally have alpha 1. Store the inverse emitter mask
 * here so transparent glass in front of a light naturally attenuates it. */
export function markFilmEmitter(shader: WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uFilmGlow = filmGlowFx.uFilmGlow;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform bool uFilmGlow;')
    .replace('#include <opaque_fragment>', /* glsl */ `#include <opaque_fragment>
      if (uFilmGlow) {
        float power = max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b));
        gl_FragColor.a = 1.0 - smoothstep(0.02, 0.55, power);
      }`);
}

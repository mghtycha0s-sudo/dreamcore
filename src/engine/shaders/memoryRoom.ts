import * as THREE from 'three';
import { dreamFxUniforms } from '../builders/buildingBuilders';
import { filmGlowFx } from './filmGlow';

let room: THREE.ShaderMaterial | undefined;

/** The only real surface is the opening. Its front shows a room in permanent
 * late afternoon. From behind, ordinary back-face culling reveals the meadow. */
export function memoryRoom(): THREE.ShaderMaterial {
  return room ??= new THREE.ShaderMaterial({
    side: THREE.FrontSide,
    uniforms: {
      uTime: dreamFxUniforms.uTime,
      uGlow: dreamFxUniforms.uGlow,
      uFilmGlow: filmGlowFx.uFilmGlow
    },
    vertexShader: /* glsl */ `
      varying vec2 vEntry;
      varying vec2 vRay;
      void main() {
        vEntry = uv - vec2(0.5, 0.0);
        // The orthographic eye in door space. A local vanishing point lets
        // us see the floor and both reveals even when looking straight in.
        vec3 eye = normalize(vec3(modelViewMatrix[0].z, modelViewMatrix[1].z, modelViewMatrix[2].z));
        vRay = (vEntry - vec2(0.0, 0.50)) * 0.54
             - vec2(0.41, 0.245) * eye.xy / max(0.60, eye.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vEntry;
      varying vec2 vRay;
      uniform float uTime, uGlow;
      uniform bool uFilmGlow;

      float aa;
      float inside(float edge) { return 1.0 - smoothstep(-aa, aa, edge); }
      float boxMask(vec2 p, vec2 size) {
        vec2 d = abs(p) - size;
        return inside(max(d.x, d.y));
      }
      float hash(float x) { return fract(sin(x * 37.27 + 17.12) * 157.53); }

      // Separate speeds per strip of glass. The thin trails disappear at
      // miniature scale instead of turning into sparkling pixels.
      float rain(vec2 p) {
        float strip = floor(p.x * 14.0);
        float h = hash(strip);
        vec2 q = vec2(fract(p.x * 14.0) - 0.27 - 0.46 * h,
          fract(p.y * 2.45 + uTime * (0.32 + 0.76 * h) + hash(strip + 9.0)) - 0.18);
        float w = clamp(14.0 * aa, 0.085, 0.29);
        float streak = (1.0 - smoothstep(0.0, w, abs(q.x)))
                     * smoothstep(-0.02, 0.0, q.y) * (1.0 - smoothstep(0.0, 0.27, q.y));
        float drop = 1.0 - smoothstep(0.0, 1.0, length(q / vec2(1.42 * w, 0.032)));
        return (streak + drop) * (1.0 - smoothstep(0.016, 0.033, aa));
      }

      vec3 windowLight(vec2 p) {
        // A second horizon further away than the glass.
        vec2 sky = p + 0.34 * vRay;
        vec3 col = mix(vec3(1.60, 0.69, 0.42), vec3(0.16, 0.30, 0.71),
                       smoothstep(-0.21, 0.28, sky.y));
        float ridge = -0.23 + 0.045 * sin(sky.x * 8.0) + 0.019 * sin(sky.x * 17.0);
        col = mix(col, vec3(0.31, 0.23, 0.52), smoothstep(-0.024, 0.036, ridge - sky.y));
        col += vec3(0.56, 0.38, 0.25) * exp(-7.0 * length(sky - vec2(0.10, -0.11)));
        col += vec3(0.48, 0.68, 0.98) * rain(p + vec2(0.18 * p.y, 0.0));
        float bars = inside(min(abs(p.x) - 0.014, abs(p.y - 0.044) - 0.009));
        return mix(col, vec3(0.48, 0.21, 0.15), bars);
      }

      vec3 curtain(vec3 col, vec2 p) {
        float side = sign(p.x);
        float tie = p.y + 0.116;
        float hem = 1.0 - smoothstep(-0.34, -0.10, p.y);
        float width = 0.068 + 0.29 * abs(tie) + 0.024 * hem * sin(1.32 * uTime + side);
        float x = abs(p.x) - 0.37;
        float fold = cos(9.0 * x / width + 0.5 * side);
        float edge = max(abs(x) - width, max(p.y - 0.383, -p.y - 0.408 + 0.014 * fold));
        vec3 fabric = mix(vec3(0.58, 0.21, 0.20), vec3(1.28, 0.76, 0.51),
                          clamp(0.50 + 0.20 * fold - 0.47 * x / width, 0.0, 1.0));
        fabric = mix(fabric, vec3(0.66, 0.29, 0.089), inside(abs(tie) - 0.013));
        return mix(col, fabric, inside(edge));
      }

      vec3 roomShell(vec2 p) {
        // Intersect the ray with the back wall, side walls and plank floor.
        float floorZ = vEntry.y / max(0.0001, -vRay.y);
        float sideZ = (0.66 - sign(vRay.x) * vEntry.x) / max(0.0001, abs(vRay.x));
        if (floorZ < min(1.0, sideZ)) {
          float x = vEntry.x + floorZ * vRay.x;
          float board = x * 7.0;
          float edge = smoothstep(0.0, 0.085, abs(fract(board) - 0.5));
          vec3 wood = vec3(0.48, 0.19, 0.105) * (0.83 + 0.17 * edge + 0.11 * hash(floor(board)));
          // Warm light from the panes, divided by the mullions.
          float beam = x - 0.115 + (1.0 - floorZ) * 0.28;
          float sun = (1.0 - smoothstep(0.26, 0.36, abs(beam))) * smoothstep(0.0, 0.043, abs(beam));
          sun *= smoothstep(0.0, 0.06, abs(floorZ - 0.50)) * (1.0 - smoothstep(0.83, 0.93, floorZ));
          float shadow = 1.0 - smoothstep(0.72, 1.30, length(vec2(x + 0.30, floorZ - 0.66) * vec2(4.5, 6.0)));
          wood = wood * (0.57 + 0.43 * sin(floorZ * 3.14)) + vec3(0.88, 0.46, 0.14) * sun;
          return wood * (1.0 - shadow * 0.60);
        }
        float y = vEntry.y + min(1.0, sideZ) * vRay.y;
        vec3 wall = mix(vec3(0.32, 0.135, 0.19), vec3(0.74, 0.34, 0.225),
                        smoothstep(0.0, 0.7, y));
        wall *= 1.0 - 0.27 * inside(y - 0.09);
        if (sideZ < 1.0) return wall * (0.59 + 0.17 * sideZ);
        wall += vec3(0.36, 0.16, 0.06) * exp(-3.3 * length(p));
        wall = mix(wall, vec3(0.28, 0.091, 0.08), boxMask(p, vec2(0.374, 0.353)));
        wall = mix(wall, windowLight(p), boxMask(p, vec2(0.34, 0.33)));
        wall = mix(wall, vec3(0.98, 0.55, 0.31), boxMask(p + vec2(0.0, 0.345), vec2(0.405, 0.016)));
        return wall;
      }

      // A tiny bedside cabinet and its lit lampshade in front
      // of the curtain. All dimensions are local to the aperture.
      vec3 lamp(vec3 col, vec2 p) {
        vec3 wood = vec3(0.21, 0.069, 0.075);
        col = mix(col, wood, boxMask(p - vec2(0.0, 0.092), vec2(0.145, 0.092)));
        col = mix(col, vec3(0.40, 0.14, 0.085), boxMask(p - vec2(0.0, 0.116), vec2(0.121, 0.038)));
        col = mix(col, vec3(0.97, 0.51, 0.19), inside(length(p - vec2(0.0, 0.116)) - 0.013));
        col = mix(col, vec3(0.56, 0.21, 0.093), boxMask(p - vec2(0.0, 0.19), vec2(0.158, 0.012)));
        col = mix(col, wood, boxMask(p - vec2(0.0, 0.266), vec2(0.012, 0.066)));
        col = mix(col, wood, boxMask(p - vec2(0.0, 0.212), vec2(0.064, 0.012)));
        p.y -= 0.357;
        col += vec3(0.84, 0.29, 0.058) * exp(-8.2 * length(p));
        float shade = inside(max(abs(p.x) + 0.39 * p.y - 0.096, abs(p.y) - 0.057));
        vec3 cloth = vec3(1.85, 0.97, 0.38) * (1.0 - p.y * 4.5 - 2.6 * abs(p.x));
        return mix(col, cloth, shade);
      }

      void main() {
        aa = max(0.001, 0.64 * max(fwidth(vEntry.x), fwidth(vEntry.y)));
        vec2 centre = vec2(0.115, 0.54);
        vec3 col = roomShell(vEntry + vRay - centre);
        col = curtain(col, vEntry + vRay * 0.90 - centre);
        col = lamp(col, vEntry + vRay * 0.66 - vec2(-0.277, 0.0));
        float reveal = min(0.50 - abs(vEntry.x), min(vEntry.y, 1.0 - vEntry.y));
        col *= mix(0.62, 1.0, smoothstep(0.0, 0.075, reveal)) * (1.0 - 0.21 * uGlow);
        float light = smoothstep(0.55, 1.28, col.g);
        gl_FragColor = vec4(col, uFilmGlow ? 1.0 - light * 0.64 : 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}

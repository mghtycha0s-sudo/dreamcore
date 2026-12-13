import * as THREE from 'three';
import { dreamFxUniforms } from '../builders/buildingBuilders';
import { filmGlowFx } from './filmGlow';
import { WATER_FOLDS, waterLightFx } from './waterLight';

export const SUN_RADIUS = 0.465;
export const SUN_HEIGHT = 1.70;
export const COURT_WATER_Y = 0.192;
export const COURT_RADIUS = 0.76;
export const COURT_RIM_Y = 1.10;
export const COURT_RIM_RADIUS = 0.78;

// The sphere and its mirror image share a slow movement relative to the roof.
const motion = /* glsl */ `
  uniform float uTime;
  float lift() { return 0.082 * sin(uTime * 0.29); }
`;

let sun: THREE.ShaderMaterial | undefined;
export function courtSun(): THREE.ShaderMaterial {
  return sun ??= new THREE.ShaderMaterial({
    uniforms: {
      uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow,
      uFilmGlow: filmGlowFx.uFilmGlow
    },
    vertexShader: /* glsl */ `
      ${motion}
      varying vec3 vSurface, vViewNormal;
      void main() {
        vSurface = normal;
        vViewNormal = normalMatrix * normal;
        vec3 p = position;
        p.y += lift();
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uGlow;
      uniform bool uFilmGlow;
      varying vec3 vSurface, vViewNormal;
      void main() {
        // All the filaments live on the sphere, including across its UV seam.
        vec3 n = normalize(vSurface);
        vec3 eye = normalize(vViewNormal);
        float t = uTime * 0.11;
        vec3 p = n * 5.5;
        p += 0.74 * sin(p.zxy + t) + 0.36 * cos(2.1 * p.yzx - t);
        float folds = sin(p.x + sin(p.z + t)) + sin(p.z - p.y + t) + cos(p.x + p.y - t);
        float vein = 1.0 - smoothstep(0.0, 0.34 + fwidth(folds), abs(folds));
        float facing = clamp(eye.z, 0.0, 1.0);
        float heat = 0.58 * n.y + 0.54 * facing - 0.21 * eye.x + 0.055 * folds;
        vec3 col = mix(vec3(0.85, 0.068, 0.012), vec3(1.86, 1.09, 0.31), smoothstep(0.06, 1.13, heat));
        col += vec3(0.14, 0.072, 0.027) * vein;
        col += vec3(1.15, 0.65, 0.21) * pow(1.0 - facing, 4.0);
        col += vec3(0.36, 0.38, 0.23) * pow(max(dot(eye, normalize(vec3(-0.4, 0.53, 0.77))), 0.0), 8.0);
        gl_FragColor = vec4(col * (1.0 - 0.12 * uGlow), uFilmGlow ? 0.26 : 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}

let water: THREE.ShaderMaterial | undefined;
export function courtWater(): THREE.ShaderMaterial {
  return water ??= new THREE.ShaderMaterial({
    uniforms: {
      uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow,
      uReflect: waterLightFx.uLocalReflections,
      uWaterLight: waterLightFx.uWaterLight, uWaterLightTint: waterLightFx.uWaterLightTint,
      uWaterLightTime: waterLightFx.uWaterLightTime,
      uSun: { value: new THREE.Vector2(SUN_HEIGHT - COURT_WATER_Y, SUN_RADIUS) },
      uRim: { value: new THREE.Vector2(COURT_RIM_Y - COURT_WATER_Y, COURT_RIM_RADIUS) },
      uRadius: { value: COURT_RADIUS }
    },
    vertexShader: /* glsl */ `
      varying vec2 vWorld, vPoint;
      varying vec3 vEye;
      void main() {
        vPoint = position.xz;
        vWorld = (modelMatrix * vec4(position, 1.0)).xz;
        vEye = normalize(vec3(modelViewMatrix[0].z, modelViewMatrix[1].z, modelViewMatrix[2].z));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${motion}
      ${WATER_FOLDS}
      uniform float uGlow, uRadius;
      uniform bool uReflect;
      uniform vec2 uSun, uRim;
      varying vec2 vWorld, vPoint;
      varying vec3 vEye;
      void main() {
        float pixel = length(fwidth(vPoint));
        float r = length(vPoint) / uRadius;
        float ripple = sin(27.0 * r - 1.2 * uTime + 0.3 * sin(vPoint.x * 17.0));
        vec3 col = mix(vec3(0.12, 0.50, 0.53), vec3(0.035, 0.12, 0.28), smoothstep(0.05, 0.94, r));
        col *= 1.0 - 0.48 * uGlow;
        col += vec3(0.55, 0.23, 0.065) * exp(-4.2 * r * r) * (1.0 - lift());
        if (uWaterLight) col += uWaterLightTint * waterFolds(vWorld, pixel) * 0.24;
        if (uReflect) {
          vec3 n = normalize(vec3(vPoint.x * ripple * 0.12, 1.0, vPoint.y * ripple * 0.12));
          vec3 ray = reflect(-vEye, n);
          vec3 sun = vec3(-vPoint.x, uSun.x + lift(), -vPoint.y);
          float distanceToSun = length(cross(ray, sun));
          float glow = 1.0 - smoothstep(uSun.y - 0.04, uSun.y + 0.13 + pixel, distanceToSun);
          // At shallow angles the illuminated lip of the opening is visible
          // instead of the sun. Both use the same local reflected ray.
          float hit = length(vPoint + ray.xz * uRim.x / max(0.01, ray.y)) - uRim.y;
          float rim = 1.0 - smoothstep(0.02, 0.10 + pixel, abs(hit));
          float openSky = 1.0 - smoothstep(-0.04, 0.04, hit);
          col += vec3(1.22, 0.63, 0.16) * (0.32 * rim + glow * openSky * step(0.0, dot(ray, sun)));
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}

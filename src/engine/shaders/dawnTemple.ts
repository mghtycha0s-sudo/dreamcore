import * as THREE from 'three';
import { dreamFxUniforms } from '../builders/buildingBuilders';
import { filmGlowFx } from './filmGlow';
import { WATER_FOLDS, waterLightFx } from './waterLight';

export const DAWN_POOL_RADIUS = 1.28;
export const DAWN_WATER_Y = 0.162;
export const DAWN_SKY_Z = -0.56;
export const DAWN_YAW = -Math.PI / 4;

// The same sunrise drives the horizon, the lit edges of the stairs and the
// reflection. The time of day outside affects contrast, never the sun's colour.
const dawn = /* glsl */ `
  uniform float uTime, uGlow;
  float rise() { return smoothstep(0.0, 1.0, 0.5 - 0.5 * cos(uTime * 0.15)); }
  float sunHeight() { return mix(1.09, 1.43, rise()); }
  const float radius = 0.465;
`;

let opening: THREE.ShaderMaterial | undefined;
export function dawnOpening(): THREE.ShaderMaterial {
  return opening ??= new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow,
      uFilmGlow: filmGlowFx.uFilmGlow, uSkyZ: { value: DAWN_SKY_Z }
    },
    vertexShader: /* glsl */ `
      varying vec3 vPoint;
      varying vec3 vEye;
      void main() {
        vPoint = position;
        vEye = normalize(vec3(modelViewMatrix[0].z, modelViewMatrix[1].z, modelViewMatrix[2].z));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${dawn}
      varying vec3 vPoint;
      varying vec3 vEye;
      uniform bool uFilmGlow;
      uniform float uSkyZ;

      vec3 morning(vec2 p, out float light) {
        // Project the solar disk into the orthographic view. Limit stretching
        // at grazing angles so it stays inside the opening.
        vec2 q = p - vec2(0.0, sunHeight());
        float side = dot(q, vEye.xy);
        float r = sqrt(max(dot(q, q) - min(side * side, 0.42 * dot(q, q)), 0.0));
        float aa = max(fwidth(r), 0.004);
        float disk = 1.0 - smoothstep(radius - aa, radius + aa, r);
        float halo = exp(-5.4 * abs(r - radius));
        vec3 sky = mix(vec3(1.22, 0.34, 0.13), vec3(0.16, 0.07, 0.29), smoothstep(0.93, 2.19, p.y));
        float angle = atan(q.x, q.y + 0.0001);
        float rays = pow(0.5 + 0.5 * cos(24.0 * angle), 12.0);
        sky += vec3(1.0, 0.50, 0.12) * halo * (0.32 + rays * 0.48);
        vec3 sun = mix(vec3(1.65, 0.52, 0.09), vec3(2.12, 1.57, 0.55), smoothstep(-0.49, 0.36, q.y));
        sky = mix(sky, sun, disk);

        // Two mountain silhouettes, a luminous layer of mist and a few slow
        // motes make a little landscape in the doorway, also after dark.
        float hill = 0.91 + 0.17 * p.x * p.x + 0.037 * sin(11.0 * p.x + 0.8);
        float haze = exp(-11.0 * abs(p.y - hill - 0.04 * sin(p.x * 7.0 + uTime * 0.24)));
        float horizon = smoothstep(hill - 0.02, hill + 0.07, p.y);
        sky = mix(vec3(0.42, 0.12, 0.32), sky, horizon);
        sky += vec3(0.65, 0.25, 0.18) * haze;
        float nearHill = 0.73 + 0.25 * p.x * p.x - 0.046 * sin(8.0 * p.x - 0.6);
        sky = mix(vec3(0.12, 0.07, 0.24), sky, smoothstep(nearHill - 0.01, nearHill + 0.04, p.y));
        vec2 cell = (p - vec2(0.0, uTime * 0.039)) * vec2(5.5, 3.2);
        float phase = dot(floor(cell), vec2(13.71, 27.19));
        vec2 star = fract(cell) - 0.5 - 0.29 * sin(phase + vec2(0.0, 8.0));
        float dust = (1.0 - smoothstep(0.0, 0.053 + aa, length(star * vec2(1.0, 1.7)))) * (1.0 - disk);
        sky += vec3(1.2, 0.71, 0.32) * dust * (0.5 + 0.5 * sin(phase + uTime));
        light = clamp(disk * horizon + 0.4 * haze + 0.3 * dust, 0.0, 1.0);
        return sky;
      }

      void main() {
        float light;
        vec3 col;
        if (vPoint.z > uSkyZ + 0.01) {
          // The gold insets share one mesh with the sky.
          light = smoothstep(vPoint.z - 0.15, vPoint.z + 0.18, rise() * 1.23 - 0.42);
          col = mix(vec3(0.45, 0.14, 0.08), vec3(1.65, 0.75, 0.24), light);
        } else {
          col = morning(vPoint.xy, light);
        }
        gl_FragColor = vec4(col * (1.0 - 0.18 * uGlow), uFilmGlow ? 1.0 - light : 1.0);
      }
    `
  });
}

let pool: THREE.ShaderMaterial | undefined;
export function dawnWater(): THREE.ShaderMaterial {
  return pool ??= new THREE.ShaderMaterial({
    uniforms: {
      uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow,
      uReflect: waterLightFx.uLocalReflections,
      uWaterLight: waterLightFx.uWaterLight, uWaterLightTime: waterLightFx.uWaterLightTime,
      uWaterLightTint: waterLightFx.uWaterLightTint,
      uPool: { value: new THREE.Vector3(DAWN_POOL_RADIUS, DAWN_WATER_Y, DAWN_SKY_Z) },
      uForward: { value: new THREE.Vector2(Math.sin(DAWN_YAW), Math.cos(DAWN_YAW)) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vPoint, vWorld;
      varying vec3 vEye;
      uniform vec2 uForward;
      void main() {
        // Rotate into the sanctuary's basis without rotating the circle's bounds.
        mat2 local = mat2(uForward.y, uForward.x, -uForward.x, uForward.y);
        vPoint = local * position.xz;
        vWorld = (modelMatrix * vec4(position, 1.0)).xz;
        vEye = normalize(vec3(modelViewMatrix[0].z, modelViewMatrix[1].z, modelViewMatrix[2].z));
        vEye.xz = local * vEye.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${dawn}
      ${WATER_FOLDS}
      varying vec2 vPoint, vWorld;
      varying vec3 vEye;
      uniform bool uReflect;
      uniform vec3 uPool;
      void main() {
        float pixel = length(fwidth(vPoint));
        float edge = uPool.x - length(vPoint);
        vec3 col = mix(vec3(0.17, 0.56, 0.62), vec3(0.035, 0.085, 0.25), smoothstep(0.0, 0.56, edge));
        col *= 1.0 - 0.48 * uGlow;
        if (uWaterLight) col += uWaterLightTint * waterFolds(vWorld, pixel) * 0.21;
        if (uReflect) {
          // Reflect the local sky at this pool's height, even on a terrace.
          float t = uTime * 0.78;
          float wave = sin(39.0 * vPoint.y + t + 2.5 * sin(8.0 * vPoint.x - t));
          wave += 0.55 * sin(67.0 * vPoint.y - 1.4 * t + sin(16.0 * vPoint.x));
          vec3 n = normalize(vec3(0.035 * wave, 1.0, 0.053 * wave));
          vec3 ray = reflect(-vEye, n);
          float dist = (uPool.z - vPoint.y) / (abs(ray.z) < 0.01 ? 0.01 : ray.z);
          vec2 hit = vec2(vPoint.x, uPool.y) + dist * ray.xy;
          float sun = length((hit - vec2(0.0, sunHeight())) * vec2(1.0, 0.83));
          float reflection = 1.0 - smoothstep(radius - 0.1, radius + 0.08 + pixel, sun);
          float trail = exp(-7.0 * abs(hit.x)) * (0.45 + 0.34 * wave);
          float mask = smoothstep(0.0, 0.25, dist) * (1.0 - smoothstep(0.6, 0.98, abs(hit.x)));
          mask *= 1.0 - smoothstep(1.86, 2.34, hit.y);
          col += mask * (vec3(0.28, 0.064, 0.10) + vec3(1.35, 0.60, 0.12) * (0.68 * reflection + trail * rise()));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

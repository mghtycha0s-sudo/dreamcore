import * as THREE from 'three';
import { dreamFxUniforms } from '../builders/buildingBuilders';
import { WATER_FOLDS, waterLightFx } from './waterLight';
import { filmGlowFx } from './filmGlow';

// Coordinates relative to the waterline, in the unrotated hall. The same
// dimensions drive the actual arches, the doorway planes and their reflections.
export const rearHall = { count: 3, pitch: 1.2, spring: 0.79, wall: -1.08, offset: 0 };
export const sideHall = { count: 2, pitch: 1.04, spring: 0.61, wall: 1.57, offset: 0.22 };
export const poolBounds = { x: -0.09, z: 0.04, width: 3.36, depth: 2.4, y: 0.135 };
export const halo = { x: 0.05, y: 0.63, z: 0.10, radius: 0.39, yaw: -0.46 };

// The passages continue beyond the footprint as a sequence of nested
// archways. Their vanishing point follows the viewer across the opening.
const corridor = /* glsl */ `
  uniform float uGlow;
  uniform float uTime;
  varying vec2 vPoint;
  varying vec3 vEye;
  vec3 passage(vec2 p, float view, float blur) {
    float dusk = smoothstep(0.27, 1.0, uGlow);
    vec3 wall = mix(vec3(0.53, 0.79, 0.79), vec3(0.12, 0.13, 0.34), dusk);
    vec3 light = mix(vec3(1.46, 0.94, 0.61), vec3(1.68, 0.57, 0.32), dusk);
    vec2 focus = vec2(-0.44 * view, 0.72);
    vec3 color = wall * 0.64;
    float scale = 1.0;
    for (int i = 0; i < 5; i++) {
      float depth = 1.0 - scale;
      vec2 q = p - focus * depth;
      float d = length(vec2(q.x, max(q.y - 1.4 * scale, 0.0))) - scale;
      float above = smoothstep(-blur, blur, q.y);
      float edge = 1.0 - smoothstep(0.0, blur + 0.045 * scale, abs(d));
      float shade = smoothstep(-0.23 * scale, 0.0, d);
      vec3 inside = mix(wall * (0.56 - 0.45 * shade), light, depth * depth * 0.86);
      color = mix(color, inside, above * (1.0 - smoothstep(-blur, blur, d)));
      color += light * (0.25 + 0.37 * dusk) * edge * above;
      scale *= 0.66;
    }
    // The pool narrows towards the same vanishing point as the columns.
    float width = clamp(1.0 - p.y / focus.y, 0.0, 1.0);
    float x = abs(p.x - focus.x * (1.0 - width));
    float path = 1.0 - smoothstep(width - blur, width + blur, x);
    vec3 channel = mix(vec3(0.09, 0.55, 0.61), vec3(0.03, 0.18, 0.34), dusk);
    float glint = 0.78 + 0.22 * sin(p.y * 57.0 + 1.7 * uTime + p.x * 6.0);
    channel += light * glint * (0.14 + 0.55 * (1.0 - width)) * exp(-6.0 * x);
    color = mix(color, channel, path * (1.0 - smoothstep(0.0, focus.y * 0.23, p.y - focus.y)));
    color += light * exp(-12.0 * length(p - focus));
    return color;
  }
`;

let portals: THREE.ShaderMaterial | undefined;
export function poolroomPassages(): THREE.ShaderMaterial {
  return portals ??= new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uGlow: dreamFxUniforms.uGlow, uTime: dreamFxUniforms.uTime, uFilmGlow: filmGlowFx.uFilmGlow },
    vertexShader: /* glsl */ `
      varying vec2 vPoint;
      varying vec3 vEye;
      void main() {
        vPoint = uv;
        vec3 right = normalize(mat3(modelViewMatrix) * cross(vec3(0, 1, 0), normal));
        vEye = right;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${corridor}
      uniform bool uFilmGlow;
      void main() {
        vec3 col = passage(vPoint, vEye.z, max(0.008, fwidth(vPoint.x) * 0.60));
        float source = smoothstep(0.82, 1.55, col.r);
        gl_FragColor = vec4(col, uFilmGlow ? 1.0 - source : 1.0);
      }
    `
  });
}

let surface: THREE.ShaderMaterial | undefined;
export function poolroomWater(): THREE.ShaderMaterial {
  return surface ??= new THREE.ShaderMaterial({
    uniforms: {
      uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow,
      uReflect: waterLightFx.uLocalReflections,
      uWaterLight: waterLightFx.uWaterLight, uWaterLightTint: waterLightFx.uWaterLightTint,
      uWaterLightTime: waterLightFx.uWaterLightTime,
      uBounds: { value: new THREE.Vector4(poolBounds.x, poolBounds.z, poolBounds.width / 2, poolBounds.depth / 2) },
      uRear: { value: new THREE.Vector4(rearHall.wall, rearHall.pitch, rearHall.spring, rearHall.count) },
      uSide: { value: new THREE.Vector4(sideHall.wall, sideHall.pitch, sideHall.spring, sideHall.count) },
      uRing: { value: new THREE.Vector4(halo.x, halo.y, halo.z, halo.radius) },
      uAxis: { value: new THREE.Vector2(Math.sin(halo.yaw), Math.cos(halo.yaw)) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vPoint;
      varying vec2 vWorld;
      varying vec3 vEye;
      void main() {
        vPoint = position.xz;
        vWorld = (modelMatrix * vec4(position, 1.0)).xz;
        // The camera is orthographic. Express its direction in the pool's
        // basis, independent of placement, terrace height and rotation.
        vEye = normalize(vec3(modelViewMatrix[0].z, modelViewMatrix[1].z, modelViewMatrix[2].z));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${corridor}
      ${WATER_FOLDS}
      varying vec2 vWorld;
      uniform vec4 uBounds, uRing, uRear, uSide;
      uniform vec2 uAxis;
      uniform bool uReflect;

      // The global mirror is clipped to the river plane. Intersect the local
      // reflected ray with the two arcades and the halo at this pool's height.
      vec3 mirrorHall(vec3 ray, float pixel) {
        float rear = ray.z < -0.001 ? (uRear.x - vPoint.y) / ray.z : 100.0;
        float side = ray.x > 0.001 ? (uSide.x - vPoint.x) / ray.x : 100.0;
        bool back = rear < side;
        float t = min(rear, side);
        vec4 hall = back ? uRear : uSide;
        vec2 hit = vPoint + ray.xz * t;
        float along = back ? hit.x : hit.y - ${sideHall.offset};
        float h = t * ray.y;
        vec3 sky = mix(vec3(0.40, 0.72, 0.83), vec3(0.18, 0.11, 0.34), uGlow);
        vec3 col = sky;
        if (t > 0.0 && abs(along) < hall.y * hall.w * 0.5 && h < hall.z + hall.y * 0.58) {
          float x = (fract(along / hall.y + 0.5 * hall.w) - 0.5) * hall.y;
          float radius = hall.y * 0.5 - 0.10;
          float d = length(vec2(x, max(h - hall.z, 0.0))) - radius;
          vec3 inside = passage(vec2(x / radius, h * 1.4 / hall.z), back ? vEye.x : vEye.z, 0.065 + pixel);
          col = mix(inside, vec3(0.90, 0.75, 0.72) * (1.0 - 0.8 * uGlow), smoothstep(-0.04, 0.04, d));
        }
        float denom = dot(ray.xz, uAxis);
        if (abs(denom) > 0.01) {
          float dist = dot(uRing.xz - vPoint, uAxis) / denom;
          if (dist > 0.0 && dist < t) {
            vec3 q = vec3(vPoint.x, 0.0, vPoint.y) + dist * ray - uRing.xyz;
            float band = abs(length(q) - uRing.w);
            float rim = 1.0 - smoothstep(0.012, 0.045 + pixel, band);
            float pearl = 1.0 - smoothstep(0.060, 0.113 + pixel, length(q - ray * dot(q, ray)));
            col += vec3(1.8, 0.83, 0.49) * (rim + pearl + 0.34 * exp(-12.0 * band));
          }
        }
        return col;
      }

      void main() {
        float pixel = length(fwidth(vPoint));
        float t = uTime * 0.72;
        vec2 ripple = sin(vWorld * vec2(7.5, 6.3) + t + sin(vWorld.yx * 4.1 - t));
        ripple += 0.38 * cos(vWorld.yx * 17.0 - vec2(t, -t) * 1.7);
        vec3 N = normalize(vec3(0.021 * ripple.x, 1.0, 0.021 * ripple.y));
        vec2 p = vPoint + ripple * 0.014;
        vec2 edge = uBounds.zw - abs(vPoint - uBounds.xy);
        float depth = smoothstep(0.0, 0.81, min(edge.x, edge.y));
        vec2 tile = abs(fract(p * 6.0) - 0.5);
        float grout = smoothstep(0.433, 0.50, max(tile.x, tile.y)) * (1.0 - smoothstep(0.024, 0.09, pixel));
        vec3 col = mix(vec3(0.15, 0.68, 0.65), vec3(0.016, 0.29, 0.44), depth);
        col *= (1.0 - 0.34 * grout) * mix(vec3(1.0), vec3(0.22, 0.41, 0.61), uGlow);
        col += vec3(0.035, 0.42, 0.48) * exp(-6.0 * min(edge.x, edge.y)) * uGlow;
        if (uWaterLight) col += uWaterLightTint * waterFolds(vWorld + ripple * 0.035, pixel) * 0.48;
        if (uReflect) {
          vec3 reflected = mirrorHall(reflect(-vEye, N), pixel);
          float fresnel = pow(1.0 - max(dot(vEye, N), 0.0), 3.0);
          col = mix(col, reflected, 0.26 + 0.33 * fresnel);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

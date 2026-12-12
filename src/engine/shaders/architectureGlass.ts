import * as THREE from 'three';
import { shimmerFx } from './materialShimmer';
import { filmGlowFx } from './filmGlow';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vRight;
  varying vec3 vUp;

  void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vRight = normalize(modelMatrix[0].xyz);
    vUp = normalize(modelMatrix[1].xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const viewDirection = /* glsl */ `
  vec3 towardsCamera() {
    return normalize(vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z));
  }
`;

/** Project each pane before it is merged. Two normalised bytes per vertex
 * keep the original UV channel free for the existing living-window IDs. */
export function addPaneCoordinates(geometry: THREE.BufferGeometry): void {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const { position, normal } = geometry.attributes;
  const pane = new THREE.Uint8BufferAttribute(new Uint8Array(position.count * 2), 2, true);
  const width = Math.max(0.001, max.x - min.x);
  const depth = Math.max(0.001, max.z - min.z);
  const height = Math.max(0.001, max.y - min.y);
  for (let i = 0; i < position.count; i++) {
    const side = Math.abs(normal.getX(i)) > Math.abs(normal.getZ(i));
    const u = side ? (position.getZ(i) - min.z) / depth : (position.getX(i) - min.x) / width;
    const flip = side ? normal.getX(i) > 0 : normal.getZ(i) < 0;
    pane.setXY(i, flip ? 1 - u : u, (position.getY(i) - min.y) / height);
  }
  geometry.setAttribute('paneUv', pane);
}

export const WINDOW_INTERIOR = /* glsl */ `
  uniform bool uMaterialShimmer;
  varying vec2 vPaneUv;
  ${viewDirection}

  void windowInterior(vec3 N, float id, inout vec3 paint, inout vec3 emission) {
    vec3 eye = towardsCamera();
    float facing = abs(dot(eye, N));
    vec2 sight = vec2(dot(eye, vec3(N.z, 0.0, -N.x)), eye.y);
    vec2 back = vPaneUv - 0.5 - 0.14 * sight / max(0.42, facing);
    float blur = clamp(0.48 * length(fwidth(vPaneUv)), 0.018, 0.23);
    float wall = smoothstep(0.36 - blur, 0.36 + blur, max(abs(back.x), abs(back.y)));
    float floorLight = 1.0 - smoothstep(-0.37, -0.10, back.y);
    float rim = (1.0 - facing) * (1.0 - facing);
    paint *= 1.0 - 0.29 * wall;
    emission *= 1.0 - 0.39 * wall;
    emission += vec3(0.075, 0.048, 0.033) * floorLight + vec3(0.11, 0.16, 0.22) * rim;
    // A few panes hold the opposite hour: dusk at noon, peach dawn at night.
    if (id > 0.956 && abs(N.y) < 0.25) {
      float horizon = smoothstep(-0.28, 0.28, back.y);
      vec3 dusk = mix(vec3(0.78, 0.29, 0.20), vec3(0.075, 0.048, 0.21), horizon);
      vec3 dawn = mix(vec3(1.0, 0.60, 0.41), vec3(0.24, 0.57, 0.91), horizon);
      emission = mix(dusk, dawn, smoothstep(0.35, 0.89, uGlow)) * (1.0 - 0.66 * wall);
    }
  }
`;

export function createRibbedGlass(time: { value: number }, glow: { value: number }, station = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    uniforms: { uTime: time, uGlow: glow, uStation: { value: station ? 1 : 0 },
      uMaterialShimmer: shimmerFx.uMaterialShimmer },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      uniform float uTime;
      uniform float uGlow;
      uniform float uStation;
      uniform bool uMaterialShimmer;
      ${viewDirection}

      void main() {
        vec3 view = towardsCamera();
        float grazing = pow(clamp(1.0 - abs(dot(normalize(vNormal), view)), 0.0, 1.0), 1.5);
        float ribs = vUv.x * 26.0 + grazing * 0.72;
        float rib = 0.5 + 0.5 * cos(ribs * 6.283185);
        rib = mix(rib, 0.5, smoothstep(0.18, 0.85, fwidth(ribs)));
        float sheen = 0.5 + 0.5 * sin(vUv.y * 8.0 + grazing * 6.0 - uTime * 0.36 + 0.28 * rib);
        vec3 color = mix(vec3(0.27, 0.69, 0.73), vec3(0.84, 0.52, 0.82), sheen);
        color += 0.28 * rib + uGlow * vec3(0.2, 0.15, 0.32);
        float alpha = 0.13 + grazing * 0.18 + 0.085 * rib;
        color = mix(color, mix(vec3(0.39, 0.57, 0.62), vec3(0.7, 0.75, 0.72), grazing) + 0.08 * sheen, uStation);
        alpha = mix(alpha, 0.15 + 0.30 * grazing, uStation);
        if (uMaterialShimmer) {
          // Refract a soft sky gradient through flutes, fading unresolved ribs.
          vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          vec3 axis = abs(n.y) < 0.97 ? vec3(0, 1, 0) : vec3(0, 0, 1);
          float slope = sin(ribs * 6.283185) * (1.0 - smoothstep(0.16, 0.72, fwidth(ribs)));
          vec3 facet = normalize(n + 0.24 * slope * normalize(cross(axis, n)));
          vec3 bent = refract(-view, facet, 0.68);
          float band = smoothstep(-0.82, 0.88, sin(vUv.y * 6.0 + dot(bent, vec3(4.0, 2.0, -3.0))));
          vec3 sky = mix(vec3(0.52, 0.87, 0.98), vec3(1.0, 0.68, 0.77), band);
          color = mix(color, sky, 0.32) + sky * (0.32 * grazing + 0.12 * rib);
          alpha += 0.045 * band + 0.08 * grazing;
        }
        gl_FragColor = vec4(color, alpha);
      }
    `
  });
}

export function createDeepWindow(time: { value: number }, glow: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    uniforms: { uTime: time, uGlow: glow, uMaterialShimmer: shimmerFx.uMaterialShimmer, uFilmGlow: filmGlowFx.uFilmGlow },
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vRight;
      varying vec3 vUp;
      uniform bool uFilmGlow;
      uniform bool uMaterialShimmer;
      uniform float uTime;
      uniform float uGlow;
      ${viewDirection}

      void main() {
        vec3 view = towardsCamera();
        float normal = max(0.45, dot(vNormal, view));
        vec2 shift = clamp(vec2(dot(view, vRight), dot(view, vUp)) / normal, -1.5, 1.5) * 0.16;
        vec2 uv = vUv - 0.5;
        vec3 color = mix(vec3(0.38, 0.23, 0.35), vec3(0.12, 0.09, 0.28), uGlow);
        for (int i = 0; i < 6; i++) {
          float depth = float(i) / 5.0;
          vec2 opening = vec2(0.49, 0.49) * mix(1.0, 0.18, depth);
          vec2 p = abs(uv + shift * depth) - opening;
          float distance = max(p.x, p.y);
          float inside = 1.0 - smoothstep(-0.009, 0.009, distance);
          float frame = 1.0 - smoothstep(0.005, 0.018, abs(distance));
          vec3 tile = mix(vec3(0.53, 0.32, 0.45), vec3(0.15, 0.27, 0.43), depth);
          color = mix(color, tile, inside);
          color += frame * vec3(0.27, 0.29, 0.37) * (1.0 - depth * 0.45);
        }
        float lantern = 1.0 - smoothstep(0.017, 0.043, length((uv + shift) * vec2(1.0, 0.65)));
        color += lantern * vec3(1.35, 0.51, 0.19) * (0.7 + 0.18 * sin(uTime * 1.3));
        if (uMaterialShimmer) {
          vec2 inner = abs(uv + shift * 0.86);
          float opening = 1.0 - smoothstep(0.065, 0.16, max(inner.x, inner.y));
          color += opening * mix(vec3(0.12, 0.17, 0.36), vec3(0.52, 0.26, 0.14), uGlow);
          color += vec3(0.18, 0.25, 0.36) * pow(max(0.0, 1.0 - normal), 2.0);
        }
        gl_FragColor = vec4(color, uFilmGlow ? 1.0 - lantern : 1.0);
      }
    `
  });
}

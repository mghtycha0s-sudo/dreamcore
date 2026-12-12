import * as THREE from 'three';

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

export function createRibbedGlass(time: { value: number }, glow: { value: number }, station = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    uniforms: { uTime: time, uGlow: glow, uStation: { value: station ? 1 : 0 } },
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
        gl_FragColor = vec4(color, alpha);
      }
    `
  });
}

export function createDeepWindow(time: { value: number }, glow: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    uniforms: { uTime: time, uGlow: glow },
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vRight;
      varying vec3 vUp;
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
        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
}

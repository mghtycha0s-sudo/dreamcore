import * as THREE from 'three';

export interface SkyUniforms {
  [uniform: string]: THREE.IUniform;
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uMoonDir: { value: THREE.Vector3 };
  uSkyZenith: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uSkyGround: { value: THREE.Color };
  uSunGlowColor: { value: THREE.Color };
  uNightFactor: { value: number };
}

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = vec4(clipPos.xy, clipPos.w * 0.999, clipPos.w);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyGround;
  uniform vec3 uSunGlowColor;
  uniform float uNightFactor;

  varying vec3 vDir;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;

    // Horizon -> Zenith sky dome gradient
    float upT = pow(clamp(h, 0.0, 1.0), 0.55);
    vec3 col = mix(uSkyHorizon, uSkyZenith, upT);

    // Below-horizon desert haze
    if (h < 0.0) {
      col = mix(uSkyHorizon, uSkyGround, clamp(-h * 3.5, 0.0, 1.0));
    }

    // Solar disc & warm golden atmospheric halo
    vec3 sDir = normalize(uSunDir);
    float sunCos = max(dot(dir, sDir), 0.0);
    float sunVis = smoothstep(-0.14, 0.08, sDir.y);
    float halo = pow(sunCos, 7.0) * 0.42 + pow(sunCos, 42.0) * 0.55;
    float disc = smoothstep(0.9985, 0.9994, sunCos);
    col += uSunGlowColor * (halo + disc * 1.6) * sunVis;

    // Starry night sky & glowing crescent/full moon
    if (uNightFactor > 0.01 && h > 0.02) {
      vec3 starGrid = floor(dir * 230.0);
      float starSeed = hash31(starGrid);
      if (starSeed > 0.991) {
        vec3 cellCenter = normalize(starGrid + 0.5);
        float dist = length(dir - cellCenter) * 230.0;
        float twinkle = 0.65 + 0.35 * sin(uTime * (1.5 + fract(starSeed * 73.1) * 3.5) + starSeed * 100.0);
        float starBright = smoothstep(0.38, 0.05, dist) * twinkle;
        float horizonFade = smoothstep(0.03, 0.25, h);
        col += vec3(0.95, 0.93, 1.0) * starBright * uNightFactor * horizonFade * 1.15;
      }

      // Moon disc + silver-blue halo
      vec3 mDir = normalize(uMoonDir);
      float moonCos = max(dot(dir, mDir), 0.0);
      float moonHalo = pow(moonCos, 24.0) * 0.32;
      float moonDisc = smoothstep(0.9986, 0.9992, moonCos);
      // Subtle crescent shadow offset
      vec3 shadowOffset = normalize(mDir + vec3(0.032, -0.015, 0.02));
      float crescentMask = 1.0 - smoothstep(0.9988, 0.9994, max(dot(dir, shadowOffset), 0.0)) * 0.65;
      col += vec3(0.82, 0.88, 1.0) * (moonHalo + moonDisc * crescentMask * 1.8) * uNightFactor;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createSkyDome(): { mesh: THREE.Mesh; uniforms: SkyUniforms } {
  const uniforms: SkyUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.6, 0.35, 0.5).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.5, 0.55, -0.4).normalize() },
    uSkyZenith: { value: new THREE.Color(0x4c8ec4) },
    uSkyHorizon: { value: new THREE.Color(0xf6be7a) },
    uSkyGround: { value: new THREE.Color(0xdca76b) },
    uSunGlowColor: { value: new THREE.Color(0xffcf7c) },
    uNightFactor: { value: 0 }
  };

  const geo = new THREE.SphereGeometry(210, 36, 24);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}

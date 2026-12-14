import * as THREE from 'three';

export interface DreamSkyUniforms {
  [uniform: string]: THREE.IUniform;
  uTime: { value: number };
  uTop: { value: THREE.Color };
  uBottom: { value: THREE.Color };
  uGlow: { value: THREE.Color };
  uStars: { value: number };
  uResolution: { value: THREE.Vector2 };
  /** 1 while walking: the backdrop becomes a real sky with sun and moon. */
  uWalk: { value: number };
  /** Walk camera rotation and tan of its half field of view (x with aspect). */
  uCamRot: { value: THREE.Matrix3 };
  uTanFov: { value: THREE.Vector2 };
  uSunDir: { value: THREE.Vector3 };
  uMoonDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uNight: { value: number };
}

// Full-screen backdrop: the void the diorama floats in. Drawn after the other opaque
// meshes, at the far plane, so only the pixels nothing covers are shaded.
const SKY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uTop;
  uniform vec3 uBottom;
  uniform vec3 uGlow;
  uniform float uStars;
  uniform vec2 uResolution;
  uniform float uWalk;
  uniform mat3 uCamRot;
  uniform vec2 uTanFov;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uSunColor;
  uniform float uNight;
  varying vec2 vUv;

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }

  // Angular radii: a touch larger than in waking life
  const float SUN_R = 0.03;
  const float MOON_R = 0.026;

  /** Sun and moon on the sky dome, seen from the walk camera. */
  vec3 celestial(vec3 col, vec2 uv) {
    vec3 ray = normalize(uCamRot * vec3((uv.x * 2.0 - 1.0) * uTanFov.x, (uv.y * 2.0 - 1.0) * uTanFov.y, -1.0));
    float above = smoothstep(-0.004, 0.02, ray.y);

    // Sun: a bright disc in a warm halo, sinking out of sight at the horizon
    float sd = acos(clamp(dot(ray, uSunDir), -1.0, 1.0));
    float sunUp = smoothstep(-0.05, 0.02, uSunDir.y);
    float disc = 1.0 - smoothstep(SUN_R * 0.92, SUN_R, sd);
    float halo = exp(-sd * 10.0) * 0.32 + exp(-sd * 2.6) * 0.1;
    col += (mix(vec3(1.0, 0.97, 0.9), uSunColor, 0.45) * disc * 2.4 + uSunColor * halo) * sunUp * above;

    // Moon: a small sphere lit from the sun's side, so its phase shows by itself
    vec3 m = normalize(uMoonDir);
    vec3 side = abs(m.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 u = normalize(cross(m, side));
    vec3 v = cross(u, m);
    vec2 local = vec2(dot(ray, u), dot(ray, v)) / MOON_R;
    float r2 = dot(local, local);
    float moonUp = smoothstep(-0.03, 0.02, m.y) * above * step(0.0, dot(ray, m));
    if (r2 < 1.0) {
      // The surface normal faces the viewer; the half turned to the sun is lit
      vec3 n = local.x * u + local.y * v - sqrt(1.0 - r2) * m;
      float lit = smoothstep(-0.06, 0.1, dot(n, uSunDir));
      float maria = 1.0 - 0.18 * smoothstep(0.45, 0.8, noise(local * 2.6 + 3.0));
      float edge = 1.0 - smoothstep(0.88, 1.0, r2);
      vec3 face = vec3(0.95, 0.94, 1.02) * maria * (lit * 0.95 + 0.04);
      // By day a pale ghost, by night bright; the dark side hides the stars behind it
      float strength = mix(0.4, 1.05, uNight) * edge * moonUp;
      col = mix(col, col * mix(1.0, 0.55, uNight) + face, strength);
    }
    float md = acos(clamp(dot(ray, m), -1.0, 1.0));
    col += vec3(0.75, 0.78, 1.0) * exp(-md * 14.0) * 0.1 * uNight * moonUp;
    return col;
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec3 col = mix(uBottom, uTop, smoothstep(0.0, 1.0, uv.y));

    // Soft warm horizon glow behind the island, centred, so no side is favoured
    vec2 g = (uv - vec2(0.5, 0.18)) * vec2(aspect * 0.55, 1.6);
    col += uGlow * (exp(-dot(g, g) * 2.0) * 0.35 + exp(-dot(g, g) * 0.4) * 0.1);

    // Slow nebula veils
    vec2 q = uv * vec2(aspect, 1.0) * 2.2;
    float veil = noise(q + vec2(uTime * 0.01, 0.0)) * 0.6 + noise(q * 2.3 - vec2(0.0, uTime * 0.015)) * 0.4;
    col += mix(uTop, uGlow, 0.35) * smoothstep(0.55, 0.95, veil) * 0.12;

    // Pixel-stable twinkling stars
    vec2 sp = gl_FragCoord.xy / 3.0;
    vec2 cell = floor(sp);
    float s = hash(cell);
    float star = step(0.9965, s) * (0.55 + 0.45 * sin(uTime * (0.8 + s * 2.0) + s * 90.0));
    col += vec3(1.0, 0.94, 1.0) * star * uStars * smoothstep(0.15, 0.6, uv.y);

    // Shooting stars: two independent lanes, each fires a short streak now and then
    vec2 sky = vec2(uv.x * aspect, uv.y);
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      float period = 9.0 + fi * 5.0;
      float slot = floor(uTime / period + fi * 0.37);
      float local = fract(uTime / period + fi * 0.37) * period; // seconds into the slot
      float h1 = hash(vec2(slot, fi * 7.1));
      float h2 = hash(vec2(slot * 1.7, fi + 3.3));
      float life = 0.9;
      float k = local / life;
      if (h1 > 0.55 || k > 1.0) continue;
      vec2 start = vec2((0.2 + 0.6 * h2) * aspect, 0.62 + 0.3 * h1);
      vec2 dir = normalize(vec2(mix(-1.0, 1.0, step(0.5, h2)) * 0.85, -0.42));
      vec2 head = start + dir * k * 0.32;
      vec2 rel = sky - head;
      float along = dot(rel, -dir);
      float across = abs(rel.x * dir.y - rel.y * dir.x);
      float tail = 0.11;
      float streak = step(0.0, along) * (1.0 - smoothstep(0.0, tail, along))
                   * (1.0 - smoothstep(0.0, 0.0022, across));
      float headGlow = exp(-dot(rel, rel) * 60000.0);
      float fade = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.65, 1.0, k));
      col += vec3(1.0, 0.92, 0.98) * (streak * 0.9 + headGlow * 1.6) * fade * uStars;
    }

    if (uWalk > 0.5) col = celestial(col, uv);

    // Soft vignette into the deep void
    vec2 v = (uv - 0.5) * vec2(aspect, 1.0);
    col *= 1.0 - dot(v, v) * 0.35;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** After the terrain (TERRAIN_RENDER_ORDER), before the water and everything transparent. */
const BACKDROP_RENDER_ORDER = 0.5;

export function createDreamBackdrop(): { mesh: THREE.Mesh; uniforms: DreamSkyUniforms } {
  const uniforms: DreamSkyUniforms = {
    uTime: { value: 0 },
    uTop: { value: new THREE.Color(0x2a2160) },
    uBottom: { value: new THREE.Color(0x120f33) },
    uGlow: { value: new THREE.Color(0xffb08a) },
    uStars: { value: 0.6 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uWalk: { value: 0 },
    uCamRot: { value: new THREE.Matrix3() },
    uTanFov: { value: new THREE.Vector2(1, 1) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
    uSunColor: { value: new THREE.Color(0xfff1dc) },
    uNight: { value: 0 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = BACKDROP_RENDER_ORDER;
  mesh.userData.noAO = true;
  mesh.name = 'DreamVoidBackdrop';
  return { mesh, uniforms };
}

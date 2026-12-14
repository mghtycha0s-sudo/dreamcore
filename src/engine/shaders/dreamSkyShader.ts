import * as THREE from 'three';
import { PRISMA_COSMOS } from './prismaCosmos';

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
  /** World to star frame: the heavens turn with the sun around the pole of its arc. */
  uStarRot: { value: THREE.Matrix3 };
  /** Moonlight in the sky: illumination while the moon is up. Pales the stars. */
  uMoonGlow: { value: number };
  /** 1 on hazy nights: a ring around the moon. */
  uHalo: { value: number };
  /** 1 on meteor-shower nights. */
  uShower: { value: number };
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
  uniform mat3 uStarRot;
  uniform float uMoonGlow;
  uniform float uHalo;
  uniform float uShower;
  varying vec2 vUv;

  ${PRISMA_COSMOS}

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
    float a = mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), u.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), u.x), u.y);
    float b = mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), u.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), u.x), u.y);
    return mix(a, b, u.z);
  }

  // Angular radii: a touch larger than in waking life
  const float SUN_R = 0.03;
  const float MOON_R = 0.026;
  // The diorama sees a fixed patch of sky: half height of its view and how far it looks up
  const float DIORAMA_TAN = 0.75;
  const float DIORAMA_PITCH = 0.62;
  // The Milky Way in the star frame: the pole of its great circle and its bright core
  const vec3 BAND_N = vec3(0.028, 0.848, -0.529);
  const vec3 BAND_CORE = vec3(-0.918, 0.231, 0.322);

  /**
   * One layer of stars fixed on the sphere: each cell of a cube map around the
   * viewer holds at most one star, so every pixel looks at a single candidate.
   * milky raises the density inside the Milky Way.
   */
  vec3 starLayer(vec3 r, float cells, float density, float bright, float px, float milky) {
    vec3 a = abs(r);
    vec2 f; float face;
    if (a.x >= a.y && a.x >= a.z) { f = r.yz / a.x; face = r.x > 0.0 ? 0.0 : 1.0; }
    else if (a.y >= a.z) { f = r.xz / a.y; face = r.y > 0.0 ? 2.0 : 3.0; }
    else { f = r.xy / a.z; face = r.z > 0.0 ? 4.0 : 5.0; }
    vec2 g = (f * 0.5 + 0.5) * cells;
    vec2 cell = floor(g);
    vec3 seed = vec3(cell, face * 131.0 + cells);
    float h = hash3(seed);
    if (h > density * (1.0 + milky * 2.5)) return vec3(0.0);
    vec2 off = 0.25 + 0.5 * vec2(hash3(seed + 11.0), hash3(seed + 23.0));
    // A cube-face unit is about one radian at the face centre and shrinks towards its edges
    float dist = length(g - cell - off) * (2.0 / cells) / (1.0 + 0.75 * dot(f, f));
    float m = hash3(seed + 37.0);
    float size = px * (0.75 + 0.9 * bright * m * m);
    float glow = exp(-dist * dist / (size * size)) + exp(-dist / (px * 4.0)) * 0.08 * bright * m;
    // From cool blue through white to peach
    float temp = hash3(seed + 53.0);
    vec3 tint = temp < 0.3 ? vec3(0.72, 0.8, 1.0) : temp < 0.78 ? vec3(1.0, 0.97, 1.0) : vec3(1.0, 0.84, 0.74);
    float twinkle = 0.72 + 0.28 * sin(uTime * (0.7 + m * 2.4) + h * 400.0);
    return tint * glow * (0.3 + 0.7 * m) * bright * twinkle;
  }

  /** Brightness of the Milky Way along a star-frame direction, with its colour. */
  float milkyWay(vec3 s, out vec3 tint) {
    float b = dot(s, BAND_N);
    float width = 0.17 + 0.08 * noise3(s * 3.0 + 1.7);
    float band = exp(-b * b / (width * width));
    if (band < 0.01) { tint = vec3(0.0); return 0.0; }
    float cloud = noise3(s * 5.0) * 0.5 + noise3(s * 11.0) * 0.3 + noise3(s * 24.0) * 0.2;
    // Dark dust lanes wind along the middle
    float lane = b + 0.05 * (noise3(s * 4.0 + 7.0) - 0.5);
    float dust = exp(-lane * lane / 0.0022) * smoothstep(0.35, 0.65, noise3(s * 8.0 + 3.0));
    float core = 1.0 + 1.4 * pow(max(dot(s, BAND_CORE), 0.0), 5.0);
    vec3 lavender = vec3(0.7, 0.62, 1.0), rose = vec3(1.0, 0.7, 0.86), pearl = vec3(1.0, 0.97, 0.94);
    tint = mix(mix(lavender, rose, smoothstep(0.35, 0.7, noise3(s * 2.5 + 9.0))), pearl, smoothstep(0.55, 0.85, cloud) * band);
    return band * smoothstep(0.2, 0.85, cloud) * (1.0 - 0.8 * dust) * core;
  }

  /** Meteors burn in the air: they keep their place in the sky, not on the screen. */
  vec3 shootingStars(vec3 ray, float px, float viewAz) {
    vec3 col = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      if (fi >= 2.0 + 4.0 * uShower) break;
      float period = mix(8.0 + fi * 4.0, 2.6 + fi * 0.9, uShower);
      float slot = floor(uTime / period + fi * 0.37);
      float k = fract(uTime / period + fi * 0.37) * period / 0.9;
      float h1 = hash(vec2(slot, fi * 7.1));
      if (h1 > mix(0.55, 0.85, uShower) || k > 1.0) continue;
      float h2 = hash(vec2(slot * 1.7, fi + 3.3)), h3 = hash(vec2(slot * 2.3, fi + 8.9));
      // The diorama keeps them to its patch of sky; walking, any part of the sky will do
      float az = uWalk > 0.5 ? h2 * 6.2832 : viewAz + (h2 - 0.5) * 1.4;
      float el = 0.35 + 0.45 * h3;
      vec3 start = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
      vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), start)) * (h2 * 7.0 - floor(h2 * 7.0) > 0.5 ? 1.0 : -1.0);
      vec3 down = normalize(vec3(0.0, -1.0, 0.0) + start * start.y);
      vec3 dir = normalize(side * 0.85 + down * 0.45);
      vec3 head = normalize(start + dir * k * 0.3);
      float facing = dot(ray, head);
      if (facing < 0.0) continue;
      vec3 rel = ray - head * facing;
      float along = dot(rel, -dir);
      float across = length(rel + dir * along);
      float streak = step(0.0, along) * (1.0 - smoothstep(0.0, 0.08, along)) * (1.0 - smoothstep(0.0, px * 1.6, across));
      float headGlow = exp(-dot(rel, rel) / (px * px * 4.0));
      float fade = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.65, 1.0, k));
      col += vec3(1.0, 0.92, 0.98) * (streak * 0.9 + headGlow * 1.6) * fade;
    }
    return col;
  }

  /** Sun and moon on the sky dome, seen from the walk camera. base is the sky without stars. */
  vec3 celestial(vec3 col, vec3 ray, vec3 base) {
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
      col = mix(col, base * mix(1.0, 0.8, uNight) + face, strength);
    }
    float md = acos(clamp(dot(ray, m), -1.0, 1.0));
    col += vec3(0.75, 0.78, 1.0) * (exp(-md * 14.0) * 0.1 + exp(-md * 3.5) * 0.05 * uMoonGlow) * uNight * moonUp;
    // On hazy nights a faint ring of ice light stands around the moon, reddish inside
    float ring = exp(-pow((md - 0.3) / 0.03, 2.0));
    vec3 ringTint = mix(vec3(1.0, 0.82, 0.86), vec3(0.76, 0.82, 1.0), smoothstep(0.28, 0.33, md));
    col += ringTint * (ring * 0.05 + exp(-md * 6.0) * 0.04) * uHalo * uMoonGlow * uNight * moonUp;
    return col;
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    bool walking = uWalk > 0.5;
    vec2 ndc = uv * 2.0 - 1.0;

    // Where this pixel looks: walking, through the walk camera into the dome around it;
    // in the diorama, at a fixed patch of sky above the horizon
    vec3 ray;
    float px;
    if (walking) {
      ray = normalize(uCamRot * vec3(ndc.x * uTanFov.x, ndc.y * uTanFov.y, -1.0));
      px = 2.0 * uTanFov.y / max(uResolution.y, 1.0);
    } else {
      vec3 r = normalize(vec3(ndc.x * aspect * DIORAMA_TAN, ndc.y * DIORAMA_TAN, -1.0));
      float c = cos(DIORAMA_PITCH), s = sin(DIORAMA_PITCH);
      ray = vec3(r.x, r.y * c - r.z * s, r.y * s + r.z * c);
      px = 2.0 * DIORAMA_TAN / max(uResolution.y, 1.0);
    }
    float e = ray.y;
    vec3 col;
    if (walking) {
      // A dome: dark overhead, lighter towards a hazy horizon that rings the whole sky
      col = mix(uBottom, uTop, smoothstep(-0.02, 0.8, e));
      float rim = exp(-max(e, 0.0) * 9.0);
      col = mix(col, mix(uBottom, uGlow, 0.3) + 0.02, rim * 0.45);
      col += uGlow * exp(-max(e, 0.0) * 5.0) * 0.12;
      // The sky glows warmer on the side the sun is low on
      vec3 sunFlat = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + 1e-5);
      float toward = max(dot(normalize(vec3(ray.x, 0.0, ray.z) + 1e-5), sunFlat), 0.0);
      float low = smoothstep(0.7, 0.05, uSunDir.y) * smoothstep(-0.3, -0.02, uSunDir.y);
      col += uGlow * pow(toward, 3.0) * exp(-max(e, 0.0) * 3.5) * 0.4 * low;
    } else {
      col = mix(uBottom, uTop, smoothstep(0.0, 1.0, uv.y));
      // Soft warm horizon glow behind the island, centred, so no side is favoured
      vec2 g = (uv - vec2(0.5, 0.18)) * vec2(aspect * 0.55, 1.6);
      col += uGlow * (exp(-dot(g, g) * 2.0) * 0.35 + exp(-dot(g, g) * 0.4) * 0.1);
    }

    // The heavens turn with the sun around the pole of its arc, as on Earth
    vec3 sky = uStarRot * ray;

    // Slow nebula veils, fixed among the stars
    float veil = noise3(sky * 4.0 + vec3(uTime * 0.004, 0.0, 0.0)) * 0.6 + noise3(sky * 9.0 - vec3(0.0, uTime * 0.006, 0.0)) * 0.4;
    col += mix(uTop, uGlow, 0.35) * smoothstep(0.55, 0.95, veil) * 0.12;
    vec3 base = col;

    if (uPrismaCosmos > 0.0) col = prismaCosmos(col, ray, sky, px);

    // Starlight thins towards the horizon and under a bright moon; a new moon shows the most
    float clear = smoothstep(0.0, 0.2, e) * (1.0 - 0.55 * uMoonGlow);
    float starlight = uStars * clear;
    if (starlight > 0.002) {
      vec3 mwTint;
      float mw = uNight > 0.3 ? milkyWay(sky, mwTint) : 0.0;
      float mwShow = smoothstep(0.45, 0.95, uNight) * (1.0 - 0.7 * uMoonGlow) * smoothstep(0.02, 0.25, e);
      col += mwTint * mw * 0.2 * mwShow;
      float dense = mw * mwShow;
      vec3 stars = starLayer(sky, 150.0, 0.17, 0.5, px, dense)
                 + starLayer(sky, 64.0, 0.16, 1.0, px, dense)
                 + starLayer(sky, 22.0, 0.12, 2.2, px, 0.0);
      col += stars * starlight;
    }

    col += shootingStars(ray, px, 0.0) * uStars * smoothstep(0.02, 0.15, e);

    if (walking) col = celestial(col, ray, base);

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
    uNight: { value: 0 },
    uStarRot: { value: new THREE.Matrix3() },
    uMoonGlow: { value: 0 },
    uHalo: { value: 0 },
    uShower: { value: 0 }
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

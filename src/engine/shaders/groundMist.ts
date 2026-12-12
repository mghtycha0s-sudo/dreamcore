import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { WorldPresetId } from '../../state/worldPresets';
import type { PlacedBuilding } from '../../state/worldState';
import type { MoodLook } from '../dreamMoods';

const MAX_SURFACE_Y = 3.2;

/**
 * Reconstruct the scene surface from depth for the ground mist.
 * The scene depth stops the mist at walls, paths and terrain instead of drawing
 * a translucent card across their silhouettes.
 */
export class GroundMistPass extends ShaderPass {
  private readonly surface: THREE.DataTexture;
  private readonly details: THREE.DataTexture;
  private reliefVersion = -1;

  constructor(private readonly camera: THREE.OrthographicCamera, moisture: THREE.DataTexture, terrainSpan: number) {
    const size = moisture.image.width;
    const surface = new THREE.DataTexture(new Uint8Array(size * size * 2), size, size, THREE.RGFormat);
    surface.minFilter = surface.magFilter = THREE.LinearFilter;
    const details = new THREE.DataTexture(new Uint8Array(size * size * 4), size, size);
    details.minFilter = details.magFilter = THREE.LinearFilter;
    details.name = 'Mist relief and landmarks';
    super(new THREE.ShaderMaterial({
      name: 'Extended ground mist',
      uniforms: {
        tDiffuse: { value: null },
        uDepth: { value: null },
        uClipToWorld: { value: new THREE.Matrix4() },
        uMoisture: { value: moisture },
        uSurface: { value: surface },
        uDetails: { value: details },
        uWindTime: { value: 0 },
        uGlow: { value: 0 },
        uMaxSurfaceY: { value: MAX_SURFACE_Y },
        uLake: { value: 0 },
        uMountain: { value: 0 },
        uTerrainSpan: { value: terrainSpan },
        uMistColor: { value: new THREE.Color() },
        uDensity: { value: 0 }
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D uDepth;
        uniform sampler2D uMoisture;
        uniform sampler2D uSurface;
        uniform sampler2D uDetails;
        uniform float uWindTime;
        uniform float uGlow;
        uniform float uMaxSurfaceY;
        uniform float uLake;
        uniform float uMountain;
        uniform mat4 uClipToWorld;
        uniform float uTerrainSpan;
        uniform float uDensity;
        uniform vec3 uMistColor;
        varying vec2 vUv;

        float hash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = smoothstep(vec2(0.0), vec2(1.0), fract(p));
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
        }

        vec2 mapUv(vec2 xz) {
          return clamp(xz / uTerrainSpan + 0.5, 0.0, 1.0);
        }

        vec4 extendedMist(vec4 scene, vec3 hit, vec3 ray) {
          // Walk from the visible surface back towards the orthographic camera.
          // Transparent water has no depth of its own. Start at its surface,
          // never at the submerged bed (including the raised stream beds).
          vec3 upRay = ray / ray.y;
          hit += upRay * max(0.0, -hit.y);
          vec2 uv0 = mapUv(hit.xz);
          vec2 floor0 = texture2D(uSurface, uv0).rg;
          float base = floor0.r * uMaxSurfaceY;
          hit += upRay * (floor0.g * max(0.0, base - hit.y));
          float rise = texture2D(uDetails, uv0).r * 1.5;
          float span = min(1.24, base + 0.58 + min(0.77, rise) - hit.y);
          if (span <= 0.0) return scene;

          float drift = uWindTime * 0.047;
          float cloud = 0.0, scattering = 0.0;
          for (int i = 0; i < 4; i++) {
            vec3 p = hit + upRay * (span * (float(i) + 0.5) * 0.25);
            vec2 uv = mapUv(p.xz);
            vec2 surface = texture2D(uSurface, uv).rg;
            vec4 detail = texture2D(uDetails, uv);
            vec3 wet = texture2D(uMoisture, uv).rgb;
            float ground = surface.r * uMaxSurfaceY;
            float h = p.y - ground;
            float water = surface.g;
            float deep = water * smoothstep(0.26, 0.70, wet.b);
            float rim = 1.0 - smoothstep(20.0, 25.0, max(abs(p.x), abs(p.z)));
            float low = 1.0 - smoothstep(0.24, 0.98, ground);
            float meadow = smoothstep(0.06, 0.58, wet.r);
            float hollow = max(detail.g, low * meadow * (0.50 + 0.28 * uMountain));
            float shore = smoothstep(0.22, 0.78, wet.r) * (1.0 - 0.72 * water);
            float ledge = smoothstep(0.22, 0.52, detail.r * 1.5);

            // Stretched bands cross the valley slowly. A vertical phase on the
            // lee side of a step carries wisps from the lip down to its foot.
            vec2 flow = p.xz - vec2(0.48, 0.86) * drift;
            float broad = noise(flow * vec2(0.35, 0.23));
            vec2 ribbon = vec2(flow.x - 0.37 * flow.y, flow.y + 0.4 * flow.x);
            float fine = noise(ribbon * vec2(0.94, 0.43) + vec2(broad, drift * 0.24));
            float gaps = smoothstep(0.35, 0.76, 0.62 * broad + 0.38 * fine);
            float fall = noise(p.xz * 0.81 + vec2(broad, p.y * 1.68 + drift * 1.32));
            float above = smoothstep(-0.02, 0.075, h);
            float profile = 1.0 - smoothstep(0.09, mix(0.40, 0.59, hollow), h);
            float banks = max(0.68 * shore, 0.64 * hollow * (1.0 - water));
            float haze = water * mix(0.14, 0.08, uLake) * smoothstep(0.38, 0.71, fine);
            float layer = (banks * gaps + haze + 0.12 * detail.a * fine) * profile;
            float spill = ledge * (1.0 - smoothstep(0.08, detail.r * 1.5 + 0.34, h))
              * (0.12 + 0.42 * smoothstep(0.27, 0.79, fall)) * (0.34 + 0.66 * gaps);
            float bridge = detail.b * water * (0.21 + 0.42 * fine) * (1.0 - smoothstep(0.055, 0.24, h));
            float density = max(layer, spill) * (1.0 - deep) + bridge;
            density *= above * rim;
            cloud += density;
            scattering += density * detail.a;
          }
          float opacity = 1.0 - exp(-cloud * uDensity * span * length(upRay) * 0.38);
          vec3 silver = mix(uMistColor, vec3(0.49, 0.57, 0.66), 0.23);
          vec3 tint = mix(silver, vec3(1.12, 0.64, 0.42), uGlow * scattering / max(cloud, 0.001) * 0.58);
          return vec4(mix(scene.rgb, tint, opacity), scene.a);
        }

        void main() {
          vec4 scene = texture2D(tDiffuse, vUv);
          vec2 clip = vUv * 2.0 - 1.0;
          vec3 from = (uClipToWorld * vec4(clip, -1.0, 1.0)).xyz;
          vec3 ray = (uClipToWorld * vec4(clip, 1.0, 1.0)).xyz - from;
          float sceneDepth = texture2D(uDepth, vUv).r;
          gl_FragColor = sceneDepth >= 1.0 || abs(ray.y) < 0.001
            ? scene : extendedMist(scene, from + ray * sceneDepth, ray);
        }
      `
    }));
    this.surface = surface;
    this.details = details;
    this.enabled = false;
  }

  setLandscape(preset: WorldPresetId): void {
    this.uniforms.uLake.value = preset === 'lakes' ? 1 : 0;
    this.uniforms.uMountain.value = preset === 'mountains' ? 1 : 0;
  }

  updateSurface(sample: (x: number, z: number) => [height: number, water: boolean]): void {
    const { data, width } = this.surface.image as { data: Uint8Array; width: number };
    const span = this.uniforms.uTerrainSpan.value as number;
    for (let z = 0; z < width; z++) {
      for (let x = 0; x < width; x++) {
        const [height, water] = sample(((x + 0.5) / width - 0.5) * span, ((z + 0.5) / width - 0.5) * span);
        const i = (z * width + x) * 2;
        data[i] = Math.round(255 * THREE.MathUtils.clamp(height / MAX_SURFACE_Y, 0, 1));
        data[i + 1] = water ? 255 : 0;
      }
    }
    this.surface.needsUpdate = true;
  }

  /** R: local step up to a ledge. G: shelter from higher surrounding ground.
   * B: bridge footprint. A: scattered light near luminous landmarks. */
  updateDetails(buildings: readonly PlacedBuilding[], meshes: ReadonlyMap<string, THREE.Group>): void {
    const { data, width } = this.details.image as { data: Uint8Array; width: number };
    const scale = width / this.uniforms.uTerrainSpan.value;
    if (this.reliefVersion !== this.surface.version) {
      const heights = this.surface.image.data as Uint8Array;
      const height = (x: number, z: number) => {
        const col = THREE.MathUtils.clamp(x, 0, width - 1);
        const row = THREE.MathUtils.clamp(z, 0, width - 1);
        return heights[2 * (row * width + col)] * MAX_SURFACE_Y / 255;
      };
      // Half-tile samples near a cliff, longer sightlines for a valley.
      for (let z = 0; z < width; z++) for (let x = 0; x < width; x++) {
        const i = 4 * (z * width + x);
        const base = height(x, z);
        let rise = 0, shelter = 0;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const near = height(x + dx, z + dz) - base;
          const far = height(x + 2 * dx, z + 2 * dz) - base;
          rise = Math.max(rise, near, far * 0.56);
          shelter += THREE.MathUtils.smoothstep(height(x + 6 * dx, z + 6 * dz) - base, 0.23, 1.15);
        }
        data[i] = Math.round(255 * THREE.MathUtils.clamp(rise / 1.5, 0, 1));
        data[i + 1] = Math.round(255 * Math.min(1, shelter / 3.5));
      }
      this.reliefVersion = this.surface.version;
    }
    for (let i = 0; i < data.length; i += 4) data[i + 2] = data[i + 3] = 0;
    for (const b of buildings) {
      const mesh = meshes.get(b.id);
      if (!mesh) continue;
      const bridge = b.type === 'dream_bridge';
      if (!bridge && b.type !== 'pink_spire' && !(mesh.userData.nightLightPriority >= 2)) continue;
      const cx = mesh.position.x * scale + width / 2 - 0.5;
      const cz = mesh.position.z * scale + width / 2 - 0.5;
      const radius = (bridge ? 1.18 : 2.45) * scale;
      for (let z = Math.max(0, Math.ceil(cz - radius)); z <= Math.min(width - 1, cz + radius); z++) {
        for (let x = Math.max(0, Math.ceil(cx - radius)); x <= Math.min(width - 1, cx + radius); x++) {
          const i = 4 * (z * width + x) + (bridge ? 2 : 3);
          const weight = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - cx, z - cz) / radius, 0.22, 1);
          data[i] = Math.max(data[i], Math.round(255 * weight));
        }
      }
    }
    this.details.needsUpdate = true;
  }

  setLook(look: MoodLook): void {
    this.uniforms.uMistColor.value.copy(look.mistColor);
    this.uniforms.uDensity.value = look.mistDensity;
    this.uniforms.uGlow.value = look.glow;
  }

  setTime(windTime: number): void {
    this.uniforms.uWindTime.value = windTime;
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget,
      readBuffer: THREE.WebGLRenderTarget): void {
    this.uniforms.uDepth.value = readBuffer.depthTexture;
    this.uniforms.uClipToWorld.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    super.render(renderer, writeBuffer, readBuffer, 0, false);
  }

  override dispose(): void {
    this.surface.dispose();
    this.details.dispose();
    super.dispose();
  }
}

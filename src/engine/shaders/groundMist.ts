import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { WorldPresetId } from '../../state/worldPresets';

type GroundMistMode = 'off' | 'original' | 'banks';
const MAX_SURFACE_Y = 3.2;

/**
 * Integrate a thin, world-space layer only along the visible part of each ray.
 * The scene depth stops the mist at walls, paths and terrain instead of drawing
 * a translucent card across their silhouettes.
 */
export class GroundMistPass extends ShaderPass {
  private readonly surface: THREE.DataTexture;
  mode: GroundMistMode = 'off';

  constructor(private readonly camera: THREE.OrthographicCamera, moisture: THREE.DataTexture, terrainSpan: number) {
    const size = moisture.image.width;
    const surface = new THREE.DataTexture(new Uint8Array(size * size * 2), size, size, THREE.RGFormat);
    surface.minFilter = surface.magFilter = THREE.LinearFilter;
    super(new THREE.ShaderMaterial({
      name: 'Ground mist',
      uniforms: {
        tDiffuse: { value: null },
        uDepth: { value: null },
        uClipToWorld: { value: new THREE.Matrix4() },
        uMoisture: { value: moisture },
        uSurface: { value: surface },
        uMaxSurfaceY: { value: MAX_SURFACE_Y },
        uBanks: { value: false },
        uLake: { value: 0 },
        uMountain: { value: 0 },
        uTerrainSpan: { value: terrainSpan },
        uTime: { value: 0 },
        uDrift: { value: 0.4 },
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
        uniform float uMaxSurfaceY;
        uniform bool uBanks;
        uniform float uLake;
        uniform float uMountain;
        uniform mat4 uClipToWorld;
        uniform float uTerrainSpan;
        uniform float uTime;
        uniform float uDrift;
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

        float surfaceHeight(vec2 xz) {
          return texture2D(uSurface, mapUv(xz)).r * uMaxSurfaceY;
        }

        vec4 banksMist(vec4 scene, vec3 from, vec3 ray, float sceneDepth) {
          if (abs(ray.y) < 0.001) return scene;
          // Locate the terrain under the view ray, even when a roof blocks the ray higher up.
          float guide = clamp((0.22 - from.y) / ray.y, 0.0, sceneDepth);
          float base = surfaceHeight((from + ray * guide).xz);
          guide = clamp((base - from.y) / ray.y, 0.0, sceneDepth);
          base = surfaceHeight((from + ray * guide).xz);
          float layerHeight = mix(1.0, 0.74, uLake);
          float top = (base + 0.64 * layerHeight - from.y) / ray.y;
          float bottom = (base - 0.11 - from.y) / ray.y;
          float entry = max(min(top, bottom), 0.0);
          float exit = min(max(top, bottom), sceneDepth);
          if (exit <= entry) return scene;

          float drift = uTime * (0.025 + uDrift * 0.085);
          float cloud = 0.0;
          for (int i = 0; i < 3; i++) {
            float t = mix(entry, exit, (float(i) + 0.5) / 3.0);
            vec3 p = from + ray * t;
            vec2 uv = mapUv(p.xz);
            vec2 surface = texture2D(uSurface, uv).rg;
            vec3 wet = texture2D(uMoisture, uv).rgb;
            float ground = surface.r * uMaxSurfaceY;
            float airborne = (p.y - ground) / layerHeight;
            float profile = smoothstep(-0.02, 0.09, airborne) * (1.0 - smoothstep(0.16, 0.52, airborne));
            float deepWater = smoothstep(0.12, 0.61, wet.b);
            float shore = smoothstep(0.19, 0.70, wet.r) * (1.0 - 0.86 * deepWater);
            float bank = max(shore, mix(0.30, 0.13, uLake) * surface.g);
            bank *= 1.0 - 0.75 * uLake * deepWater;
            float hollow = 0.13 * (1.0 - smoothstep(0.24, 0.76, ground)) * smoothstep(0.05, 0.38, wet.r);
            float valley = (1.0 - smoothstep(6.5, 12.0, abs(p.x + 3.5)))
              * (1.0 - smoothstep(0.29, 0.68, ground));
            hollow = max(hollow, 0.19 * uMountain * valley);
            float rim = 1.0 - smoothstep(20.0, 25.0, max(abs(p.x), abs(p.z)));
            vec2 flow = p.xz - vec2(drift * 0.82, drift * 0.44);
            float bankShape = noise(flow * vec2(0.34, 0.42));
            vec2 ribbons = vec2(flow.x * 0.72 + flow.y * 0.36, flow.y - flow.x * 0.46);
            float strands = noise(ribbons * vec2(0.45, 0.92) + vec2(drift * 0.11, -drift * 0.68));
            float gaps = smoothstep(0.42, 0.73, 0.68 * bankShape + 0.32 * strands);
            // Let the mist gather on the banks without veiling the whole channel.
            float openWater = surface.g * mix(0.65, 1.0, deepWater);
            cloud += rim * max(bank, hollow) * profile * gaps * (1.0 - 0.78 * openWater);
          }
          float opacity = 1.0 - exp(-cloud * uDensity * (exit - entry) * length(ray) * 0.85);
          vec3 silver = mix(uMistColor, vec3(0.49, 0.57, 0.66), 0.22);
          return vec4(mix(scene.rgb, silver, opacity), scene.a);
        }

        void main() {
          vec4 scene = texture2D(tDiffuse, vUv);
          vec2 clip = vUv * 2.0 - 1.0;
          vec3 from = (uClipToWorld * vec4(clip, -1.0, 1.0)).xyz;
          vec3 ray = (uClipToWorld * vec4(clip, 1.0, 1.0)).xyz - from;
          float sceneDepth = texture2D(uDepth, vUv).r;
          if (uBanks) {
            gl_FragColor = banksMist(scene, from, ray, sceneDepth);
            return;
          }
          float nearLayer = (0.96 - from.y) / ray.y;
          float farLayer = (-0.08 - from.y) / ray.y;
          float entry = max(min(nearLayer, farLayer), 0.0);
          float exit = min(max(nearLayer, farLayer), sceneDepth);
          if (exit <= entry) {
            gl_FragColor = scene;
            return;
          }

          float cloud = 0.0;
          float drift = uTime * (0.04 + uDrift * 0.12);
          for (int i = 0; i < 3; i++) {
            float t = mix(entry, exit, (float(i) + 0.5) / 3.0);
            vec3 p = from + ray * t;
            vec2 uv = p.xz / uTerrainSpan + 0.5;
            vec2 wet = texture2D(uMoisture, clamp(uv, 0.0, 1.0)).rg;
            float valley = smoothstep(0.15, 0.79, max(wet.x * 0.83, wet.y));
            float rim = 1.0 - smoothstep(23.0, 26.0, max(abs(p.x), abs(p.z)));
            vec2 flow = p.xz - vec2(drift * 0.55, drift);
            float wisps = noise(flow * vec2(0.68, 0.31) + vec2(p.y * 1.8, p.y * 1.1));
            float broad = noise(flow * vec2(0.21, 0.15));
            float height = smoothstep(-0.08, 0.12, p.y) * (1.0 - smoothstep(0.20, 0.94, p.y));
            cloud += rim * valley * height * smoothstep(0.18, 0.82, wisps * 0.63 + broad * 0.37);
          }
          float opacity = 1.0 - exp(-cloud * uDensity * (exit - entry) * length(ray) / 3.0);
          gl_FragColor = vec4(mix(scene.rgb, uMistColor, opacity), scene.a);
        }
      `
    }));
    this.surface = surface;
    this.enabled = false;
  }

  setMode(mode: GroundMistMode): void {
    this.mode = mode;
    this.enabled = mode !== 'off';
    this.uniforms.uBanks.value = mode === 'banks';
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

  setLook(color: THREE.Color, density: number, drift: number): void {
    this.uniforms.uMistColor.value.copy(color);
    this.uniforms.uDensity.value = density;
    this.uniforms.uDrift.value = drift;
  }

  setTime(elapsed: number): void {
    this.uniforms.uTime.value = elapsed;
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget,
      readBuffer: THREE.WebGLRenderTarget): void {
    this.uniforms.uDepth.value = readBuffer.depthTexture;
    this.uniforms.uClipToWorld.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    super.render(renderer, writeBuffer, readBuffer, 0, false);
  }

  override dispose(): void {
    this.surface.dispose();
    super.dispose();
  }
}

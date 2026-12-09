import * as THREE from 'three';
import { GRID_SIZE, type WaterCellType, cellIndex, gridToWorldCenter } from '../state/worldState';
import { createRng } from '../utils/prng';
import { ISLAND_HALF, getWaterfallSpans } from './builders/terrainBuilder';

const FOG_CAPACITY = 190;
const DRIFT_ORB_COUNT = 16;
const STARDUST_COUNT = 260;

export interface AtmosphereLook {
  fogColor: THREE.Color;
  fogOpacity: number;
  voidCloudColor: THREE.Color;
  orbGlow: number;
  dustColor: THREE.Color;
  dustOpacity: number;
}

/**
 * Dream atmosphere: slow, low dusk fog banks over water and valleys, a glowing
 * cloud beneath the waterfalls, a few large drifting light orbs above the towers
 * and fine stardust. Everything is instanced: three draw calls in total.
 */
export class AtmosphereParticles {
  readonly root = new THREE.Group();

  private fogMesh: THREE.InstancedMesh;
  private fogUniforms = {
    uTime: { value: 0 },
    uDrift: { value: 0.4 },
    uFogColor: { value: new THREE.Color(0xe6d8ff) },
    uOpacity: { value: 0.4 }
  };

  private orbMesh: THREE.InstancedMesh;
  private orbSeeds: { x: number; y: number; z: number; r: number; speed: number; phase: number; color: THREE.Color }[] = [];
  private orbMatrix = new THREE.Matrix4();
  private orbColor = new THREE.Color();

  private dust: THREE.Points;
  private dustUniforms = {
    uTime: { value: 0 },
    uDrift: { value: 0.4 },
    uColor: { value: new THREE.Color(0xffe2c4) },
    uOpacity: { value: 0.5 }
  };

  private voidCloudColor = new THREE.Color(0xffa8c8);
  private voidCloudStart = 0;

  constructor() {
    this.fogMesh = this.createFog();
    this.orbMesh = this.createDriftOrbs();
    this.dust = this.createStardust();
    this.root.add(this.fogMesh, this.orbMesh, this.dust);
    this.root.userData.noAO = true;
    this.fogMesh.userData.noAO = true;
    this.orbMesh.userData.noAO = true;
  }

  private createFog(): THREE.InstancedMesh {
    const mat = new THREE.ShaderMaterial({
      uniforms: this.fogUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uDrift;
        varying vec2 vUv;
        varying float vSeed;
        varying vec3 vTint;
        void main() {
          vUv = uv;
          vec3 center = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float sx = length(instanceMatrix[0].xyz);
          float sy = length(instanceMatrix[1].xyz);
          vSeed = fract(sin(dot(center.xz, vec2(12.9898, 78.233))) * 43758.5453);
          #ifdef USE_INSTANCING_COLOR
            vTint = instanceColor;
          #else
            vTint = vec3(1.0);
          #endif
          float t = uTime * (0.04 + uDrift * 0.08);
          center.x += sin(t + vSeed * 6.283) * (0.6 + uDrift * 1.2);
          center.z += cos(t * 0.8 + vSeed * 4.0) * (0.5 + uDrift);
          center.y += sin(uTime * 0.2 + vSeed * 9.0) * 0.08;
          // Camera-facing billboard, wider than tall: fog banks hug the ground.
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 world = center + right * position.x * sx + up * position.y * sy;
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uFogColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vSeed;
        varying vec3 vTint;
        float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y); }
        void main() {
          vec2 p = vUv - 0.5;
          float r = length(p * vec2(1.0, 1.25));
          float shape = 1.0 - smoothstep(0.12, 0.5, r);
          float billow = n(vUv * 3.5 + vec2(uTime * 0.03 + vSeed * 10.0, vSeed * 5.0)) * 0.6
            + n(vUv * 7.0 - vec2(uTime * 0.05, 0.0)) * 0.4;
          float a = shape * smoothstep(0.25, 0.75, billow) * uOpacity;
          // Tints above 1 are self-lit cloud (the glowing void below the falls).
          float glow = max(max(vTint.r, vTint.g), vTint.b);
          vec3 col = glow > 1.01 ? vTint : uFogColor * vTint;
          gl_FragColor = vec4(col, a * (glow > 1.01 ? 0.75 : 1.0));
        }
      `
    });
    const geo = new THREE.PlaneGeometry(1, 1);
    const mesh = new THREE.InstancedMesh(geo, mat, FOG_CAPACITY);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    return mesh;
  }

  private createDriftOrbs(): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }),
      DRIFT_ORB_COUNT
    );
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    const rng = createRng(2718);
    const palette = [new THREE.Color(1.0, 0.62, 0.35), new THREE.Color(1.0, 0.55, 0.68), new THREE.Color(1.0, 0.78, 0.55)];
    for (let i = 0; i < DRIFT_ORB_COUNT; i++) {
      this.orbSeeds.push({
        x: (rng() - 0.5) * 40,
        y: 3.2 + rng() * 4.5,
        z: (rng() - 0.5) * 40,
        r: 0.12 + rng() * 0.22,
        speed: 0.6 + rng() * 0.8,
        phase: rng() * Math.PI * 2,
        color: palette[i % palette.length]
      });
    }
    mesh.setColorAt(0, palette[0]);
    return mesh;
  }

  private createStardust(): THREE.Points {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(STARDUST_COUNT * 3);
    const seeds = new Float32Array(STARDUST_COUNT);
    const rng = createRng(1618);
    for (let i = 0; i < STARDUST_COUNT; i++) {
      pos[i * 3] = (rng() - 0.5) * 48;
      pos[i * 3 + 1] = 0.4 + rng() * 7.5;
      pos[i * 3 + 2] = (rng() - 0.5) * 48;
      seeds[i] = rng() * 100;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.dustUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uDrift;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          float t = uTime * (0.05 + uDrift * 0.12);
          p.x = mod(p.x + 24.0 + t + sin(uTime * 0.21 + aSeed) * 0.9, 48.0) - 24.0;
          p.z = mod(p.z + 24.0 + t * 0.5 + cos(uTime * 0.17 + aSeed) * 0.9, 48.0) - 24.0;
          p.y += sin(uTime * 0.35 + aSeed * 3.1) * 0.35;
          vTwinkle = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(uTime * 1.3 + aSeed * 7.3), 3.0);
          gl_PointSize = 2.0 + fract(aSeed) * 2.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          gl_FragColor = vec4(uColor * 1.6, pow(1.0 - d * 2.0, 2.0) * vTwinkle * uOpacity);
        }
      `
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 7;
    return points;
  }

  /** Re-seeds fog banks along water, low valleys and the void cloud below the falls. */
  public rebuild(waterMask: WaterCellType[], heightAt: (x: number, z: number) => number): void {
    const rng = createRng(5150);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const white = new THREE.Color(1, 1, 1);
    let count = 0;
    const put = (x: number, y: number, z: number, w: number, h: number, color = white) => {
      if (count >= FOG_CAPACITY) return;
      m.compose(p.set(x, y, z), q, s.set(w, h, 1));
      this.fogMesh.setMatrixAt(count, m);
      this.fogMesh.setColorAt(count, color);
      count++;
    };

    // 1. Over water: one bank for roughly every fourth wet tile
    const wet: number[] = [];
    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) if (waterMask[i]) wet.push(i);
    for (const i of wet) {
      if (rng() > 0.3) continue;
      const { x, z } = gridToWorldCenter(i % GRID_SIZE, Math.floor(i / GRID_SIZE));
      put(x + (rng() - 0.5), 0.25 + rng() * 0.25, z + (rng() - 0.5), 3.2 + rng() * 2.6, 1.1 + rng() * 0.7);
    }

    // 2. Valley mist in low meadow hollows and around the crag rim
    for (let k = 0; k < 70; k++) {
      const x = (rng() - 0.5) * ISLAND_HALF * 2, z = (rng() - 0.5) * ISLAND_HALF * 2;
      const y = heightAt(x, z);
      const rimDist = Math.max(Math.abs(x), Math.abs(z));
      if (y > 1.2 && rimDist < 21) continue;
      put(x, y + 0.35 + rng() * 0.4, z, 3.5 + rng() * 3, 1.2 + rng() * 0.8);
    }

    // 3. Glowing cloud where the falling water lands in the void
    this.voidCloudStart = count;
    for (const span of getWaterfallSpans()) {
      const cx = (span.x0 + span.x1) / 2, cz = (span.z0 + span.z1) / 2;
      for (let k = 0; k < 9; k++) {
        put(cx + (rng() - 0.5) * 4 + span.nx * 1.5, -8.3 + rng() * 1.6, cz + (rng() - 0.5) * 3 + span.nz * (1 + rng() * 2),
          4 + rng() * 3, 2 + rng() * 1.2, this.voidCloudColor);
      }
    }

    this.fogMesh.count = count;
    this.fogMesh.instanceMatrix.needsUpdate = true;
    if (this.fogMesh.instanceColor) this.fogMesh.instanceColor.needsUpdate = true;
  }

  /** Fog banks and the glowing cloud below the waterfalls are optional. */
  public setCloudsVisible(visible: boolean): void {
    this.fogMesh.visible = visible;
  }

  public setLook(look: AtmosphereLook): void {
    this.fogUniforms.uFogColor.value.copy(look.fogColor);
    this.fogUniforms.uOpacity.value = look.fogOpacity;
    this.dustUniforms.uColor.value.copy(look.dustColor);
    this.dustUniforms.uOpacity.value = look.dustOpacity;
    this.voidCloudColor.copy(look.voidCloudColor);
    for (let i = this.voidCloudStart; i < this.fogMesh.count; i++) this.fogMesh.setColorAt(i, this.voidCloudColor);
    if (this.fogMesh.instanceColor) this.fogMesh.instanceColor.needsUpdate = true;
    this.orbGlow = look.orbGlow;
  }

  private orbGlow = 1;

  public update(elapsed: number, drift: number): void {
    this.fogUniforms.uTime.value = elapsed;
    this.fogUniforms.uDrift.value = drift;
    this.dustUniforms.uTime.value = elapsed;
    this.dustUniforms.uDrift.value = drift;

    const speed = 0.04 + drift * 0.08;
    for (let i = 0; i < this.orbSeeds.length; i++) {
      const o = this.orbSeeds[i];
      const t = elapsed * speed * o.speed + o.phase;
      const x = o.x + Math.sin(t) * 3.5;
      const z = o.z + Math.cos(t * 0.7) * 3.0;
      const y = o.y + Math.sin(elapsed * 0.4 + o.phase) * 0.35;
      const pulse = 0.85 + 0.15 * Math.sin(elapsed * 0.9 + o.phase * 2);
      this.orbMatrix.makeScale(o.r * pulse, o.r * pulse, o.r * pulse).setPosition(x, y, z);
      this.orbMesh.setMatrixAt(i, this.orbMatrix);
      this.orbColor.copy(o.color).multiplyScalar(1.4 + this.orbGlow * 2.2 * pulse);
      this.orbMesh.setColorAt(i, this.orbColor);
    }
    this.orbMesh.instanceMatrix.needsUpdate = true;
    if (this.orbMesh.instanceColor) this.orbMesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.fogMesh.geometry.dispose();
    (this.fogMesh.material as THREE.Material).dispose();
    this.orbMesh.geometry.dispose();
    (this.orbMesh.material as THREE.Material).dispose();
    this.dust.geometry.dispose();
    (this.dust.material as THREE.Material).dispose();
  }
}

import * as THREE from 'three';
import { GRID_SIZE, type WaterCellType, gridToWorldCenter } from '../state/worldState';
import { createRng } from '../utils/prng';
import { ISLAND_HALF, fallFxUniforms } from './builders/terrainBuilder';

const SPECK_COUNT = 240;
const PETALS_PER_TREE = 10;
const MAX_TREES = 48;
const BUBBLES_PER_POOL = 7;
const MAX_POOLS = 16;

export interface AmbientLook {
  /** 0 = day, 1 = deep night: pollen turns into blinking fireflies. */
  night: number;
  /** Wind strength 0..1, pushes pollen and petals. */
  wind: number;
}

/**
 * Small living details layered over the diorama, three draw calls in total:
 * pollen by day that becomes fireflies after dusk, petals drifting down from
 * blossom trees and soap bubbles rising from the pools. All motion runs on the
 * GPU from a time uniform; emitters are re-collected when buildings change.
 */
export class AmbientMotion {
  readonly root = new THREE.Group();

  private uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uWind: { value: 0.4 },
    uViewportHeight: fallFxUniforms.uViewportHeight
  };

  private specks: THREE.Points;
  private petals: THREE.Mesh;
  private bubbles: THREE.Mesh;

  constructor() {
    this.specks = this.createSpecks();
    this.petals = this.createPetals();
    this.bubbles = this.createBubbles();
    this.root.add(this.specks, this.petals, this.bubbles);
    this.root.traverse((o) => {
      o.userData.noAO = true;
      o.frustumCulled = false;
    });
  }

  // -------------------------------------------------------------------------
  // Pollen / fireflies
  // -------------------------------------------------------------------------

  private createSpecks(): THREE.Points {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPECK_COUNT * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(SPECK_COUNT), 1));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uNight;
        uniform float uWind;
        uniform float uViewportHeight;
        varying float vAlpha;
        varying float vFly;
        void main() {
          float s = aSeed;
          float t = uTime;
          vec3 p = position;
          // Lazy wandering loops; by day the pollen also drifts with the wind
          p.x += sin(t * 0.37 + s * 3.1) * 0.42 + sin(t * 0.9 + s * 7.0) * 0.08;
          p.z += cos(t * 0.31 + s * 5.3) * 0.42 + cos(t * 0.8 + s * 2.0) * 0.08;
          p.y += sin(t * 0.55 + s * 4.7) * 0.16;
          float drift = fract(t * 0.012 * (0.4 + uWind) + fract(s * 0.37)) - 0.5;
          p.xz += vec2(0.8, 0.5) * drift * 1.6 * (1.0 - uNight);

          // Fireflies blink in slow pulses, pollen just shimmers
          float blink = smoothstep(0.35, 1.0, sin(t * (0.9 + fract(s * 1.7) * 0.9) + s * 11.0));
          float fly = smoothstep(0.25, 0.75, uNight);
          float edge = smoothstep(0.5, 0.42, abs(drift));
          vAlpha = mix(0.32 * edge * (1.0 - uNight * 0.6), 0.15 + 0.85 * blink, fly);
          vFly = fly;

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float worldSize = mix(0.035, 0.075, fly) * (0.7 + 0.6 * fract(s * 3.3));
          gl_PointSize = clamp(worldSize * projectionMatrix[1][1] * uViewportHeight * 0.5, 1.0, 28.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vFly;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
          if (d > 1.0) discard;
          float core = 1.0 - smoothstep(0.0, 0.35, d);
          float halo = (1.0 - d) * (1.0 - d);
          vec3 pollen = vec3(1.0, 0.93, 0.74);
          vec3 firefly = vec3(0.78, 1.0, 0.55);
          vec3 col = mix(pollen, firefly, vFly) * mix(1.0, 2.4, vFly);
          float a = clamp((core * 0.8 + halo * 0.5) * vAlpha, 0.0, 1.0);
          gl_FragColor = vec4(max(col, vec3(0.0)), a);
        }
      `
    });
    const points = new THREE.Points(geo, mat);
    points.renderOrder = 8;
    return points;
  }

  /** Re-seeds pollen/firefly homes: mostly along water, some over the meadow. */
  public rebuildSpecks(waterMask: WaterCellType[], heightAt: (x: number, z: number) => number): void {
    const rng = createRng(7717);
    const pos = this.specks.geometry.getAttribute('position') as THREE.BufferAttribute;
    const seeds = this.specks.geometry.getAttribute('aSeed') as THREE.BufferAttribute;
    const wet: number[] = [];
    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) if (waterMask[i]) wet.push(i);
    for (let k = 0; k < SPECK_COUNT; k++) {
      let x: number, z: number;
      if (wet.length && rng() < 0.55) {
        const i = wet[Math.floor(rng() * wet.length)];
        const c = gridToWorldCenter(i % GRID_SIZE, Math.floor(i / GRID_SIZE));
        x = c.x + (rng() - 0.5) * 2.2;
        z = c.z + (rng() - 0.5) * 2.2;
      } else {
        x = (rng() - 0.5) * (ISLAND_HALF * 2 - 3);
        z = (rng() - 0.5) * (ISLAND_HALF * 2 - 3);
      }
      const y = Math.max(0, heightAt(x, z)) + 0.18 + rng() * 0.7;
      pos.setXYZ(k, x, y, z);
      seeds.setX(k, rng() * 100);
    }
    pos.needsUpdate = true;
    seeds.needsUpdate = true;
    this.specks.geometry.setDrawRange(0, SPECK_COUNT);
  }

  // -------------------------------------------------------------------------
  // Blossom petals
  // -------------------------------------------------------------------------

  private createPetals(): THREE.Mesh {
    const base = new THREE.PlaneGeometry(0.05, 0.034);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    const cap = MAX_TREES * PETALS_PER_TREE;
    geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aOrigin; // xyz crown centre, w ground height
        attribute float aSeed;
        uniform float uTime;
        uniform float uWind;
        varying float vAlpha;
        varying float vTint;
        varying float vShade;
        mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
        mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
        void main() {
          float s = aSeed;
          float dur = 7.0 + fract(s * 1.37) * 5.0;
          float t = fract(uTime / dur + fract(s * 0.731));
          float fall = smoothstep(0.0, 0.8, t);
          float ang = s * 6.2831;
          vec3 start = aOrigin.xyz + vec3(cos(ang), fract(s * 2.9) - 0.5, sin(ang)) * vec3(0.2, 0.18, 0.2);
          vec3 p = start;
          p.y = mix(start.y, aOrigin.w + 0.012, fall);
          vec2 windDir = normalize(vec2(0.8, 0.5));
          p.xz += windDir * fall * (0.35 + uWind * 1.1);
          p.x += sin(t * 14.0 + s * 3.0) * 0.07 * (1.0 - fall * 0.7);
          p.z += cos(t * 11.0 + s * 5.0) * 0.07 * (1.0 - fall * 0.7);

          // Tumbling while airborne, lying flat once landed
          float spin = (1.0 - smoothstep(0.75, 0.82, t));
          mat3 r = rotX(mix(1.5708, t * 19.0 + s * 4.0, spin)) * rotZ(t * 13.0 * spin + s * 2.0);
          vec3 local = r * position;
          vShade = 0.72 + 0.28 * abs((r * vec3(0.0, 0.0, 1.0)).y);
          vAlpha = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.88, 1.0, t));
          vTint = fract(s * 7.13);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p + local, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNight;
        varying float vAlpha;
        varying float vTint;
        varying float vShade;
        void main() {
          vec3 pink = vec3(1.0, 0.72, 0.84);
          vec3 cream = vec3(1.0, 0.9, 0.92);
          vec3 col = mix(pink, cream, vTint) * vShade * mix(1.0, 0.55, uNight);
          gl_FragColor = vec4(col, clamp(vAlpha, 0.0, 1.0));
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 6;
    return mesh;
  }

  // -------------------------------------------------------------------------
  // Soap bubbles
  // -------------------------------------------------------------------------

  private createBubbles(): THREE.Mesh {
    const base = new THREE.IcosahedronGeometry(1, 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('normal', base.getAttribute('normal'));
    const cap = MAX_POOLS * BUBBLES_PER_POOL;
    geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aOrigin;
        attribute float aSeed;
        uniform float uTime;
        uniform float uWind;
        varying vec3 vViewNormal;
        varying float vAlpha;
        varying float vHue;
        void main() {
          float s = aSeed;
          float dur = 6.0 + fract(s * 1.91) * 4.0;
          float t = fract(uTime / dur + fract(s * 0.517));
          float ang = s * 6.2831;
          vec3 p = aOrigin + vec3(cos(ang), 0.0, sin(ang)) * (0.15 + fract(s * 3.7) * 0.45);
          p.y += t * (1.2 + fract(s * 5.1) * 0.8);
          p.x += sin(t * 9.0 + s) * 0.08 + t * uWind * 0.6;
          p.z += cos(t * 7.0 + s * 2.0) * 0.08 + t * uWind * 0.35;
          float pop = smoothstep(0.9, 1.0, t);
          float radius = (0.035 + fract(s * 2.3) * 0.04) * (0.4 + 0.6 * smoothstep(0.0, 0.12, t)) * (1.0 + pop * 0.6);
          // Gentle wobble of the soap film
          vec3 n = normal;
          vec3 local = position * radius * (1.0 + 0.06 * sin(uTime * 6.0 + s * 9.0 + position.y * 4.0));
          vViewNormal = normalMatrix * n;
          vAlpha = smoothstep(0.0, 0.06, t) * (1.0 - pop);
          vHue = fract(s * 0.37);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p + local, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNight;
        varying vec3 vViewNormal;
        varying float vAlpha;
        varying float vHue;
        void main() {
          float len = max(length(vViewNormal), 1e-4);
          vec3 n = vViewNormal / len;
          float fres = 1.0 - clamp(abs(n.z), 0.0, 1.0);
          vec3 irid = 0.55 + 0.45 * cos(6.2831 * (fres * 1.4 + vHue + vec3(0.0, 0.33, 0.67)));
          float spec = smoothstep(0.86, 0.97, dot(n, normalize(vec3(-0.45, 0.6, 0.66))));
          vec3 col = irid * mix(1.0, 1.6, uNight) + vec3(spec);
          float a = clamp((fres * fres * 0.75 + 0.05 + spec * 0.8) * vAlpha, 0.0, 1.0);
          gl_FragColor = vec4(max(col, vec3(0.0)), a);
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 9;
    return mesh;
  }

  /**
   * petalTrees: crown centres (xyz) plus ground height (w); pools: water centres.
   */
  public setEmitters(petalTrees: THREE.Vector4[], pools: THREE.Vector3[]): void {
    const pGeo = this.petals.geometry as THREE.InstancedBufferGeometry;
    const pOrigin = pGeo.getAttribute('aOrigin') as THREE.InstancedBufferAttribute;
    const pSeed = pGeo.getAttribute('aSeed') as THREE.InstancedBufferAttribute;
    let n = 0;
    for (const [ti, tree] of petalTrees.slice(0, MAX_TREES).entries()) {
      for (let k = 0; k < PETALS_PER_TREE; k++) {
        pOrigin.setXYZW(n, tree.x, tree.y, tree.z, tree.w);
        pSeed.setX(n, ti * 13.7 + k * 3.917 + 0.5);
        n++;
      }
    }
    pGeo.instanceCount = n;
    pOrigin.needsUpdate = true;
    pSeed.needsUpdate = true;

    const bGeo = this.bubbles.geometry as THREE.InstancedBufferGeometry;
    const bOrigin = bGeo.getAttribute('aOrigin') as THREE.InstancedBufferAttribute;
    const bSeed = bGeo.getAttribute('aSeed') as THREE.InstancedBufferAttribute;
    n = 0;
    for (const [pi, pool] of pools.slice(0, MAX_POOLS).entries()) {
      for (let k = 0; k < BUBBLES_PER_POOL; k++) {
        bOrigin.setXYZ(n, pool.x, pool.y, pool.z);
        bSeed.setX(n, pi * 17.3 + k * 2.713 + 0.25);
        n++;
      }
    }
    bGeo.instanceCount = n;
    bOrigin.needsUpdate = true;
    bSeed.needsUpdate = true;
  }

  public setLook(look: AmbientLook): void {
    this.uniforms.uNight.value = look.night;
    this.uniforms.uWind.value = look.wind;
  }

  public update(elapsed: number): void {
    this.uniforms.uTime.value = elapsed;
  }

  public dispose(): void {
    for (const obj of [this.specks, this.petals, this.bubbles]) {
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
  }
}

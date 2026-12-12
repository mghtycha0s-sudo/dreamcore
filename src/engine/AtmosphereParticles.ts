import * as THREE from 'three';
import { createRng } from '../utils/prng';
import { surrealMode } from './surrealFlag';

const DRIFT_ORB_COUNT = 16;
const STARDUST_COUNT = 260;
// The "Original" drifting lights; keep these when the A/B toggle is retired.
const ORIGINAL_DRIFT_ORB_TRANSPARENT = false;
const ORIGINAL_DRIFT_ORB_OPACITY = 1;
/** Colour factor: brightness + uGlow * glowBoost * pulse. */
const ORIGINAL_DRIFT_ORB_BRIGHTNESS = 1.4;
const ORIGINAL_DRIFT_ORB_GLOW_BOOST = 2.2;

export interface AtmosphereLook {
  orbGlow: number;
  dustColor: THREE.Color;
  dustOpacity: number;
}

/** Instanced drifting lights and fine stardust. */
export class AtmosphereParticles {
  readonly root = new THREE.Group();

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

  constructor() {
    this.orbMesh = this.createDriftOrbs();
    this.dust = this.createStardust();
    this.root.add(this.orbMesh, this.dust);
    this.root.userData.noAO = true;
    this.orbMesh.userData.noAO = true;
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

  public setLook(look: AtmosphereLook): void {
    this.dustUniforms.uColor.value.copy(look.dustColor);
    this.dustUniforms.uOpacity.value = look.dustOpacity;
    this.orbGlow = look.orbGlow;
  }

  private orbGlow = 1;

  public update(elapsed: number, drift: number): void {
    this.dustUniforms.uTime.value = elapsed;
    this.dustUniforms.uDrift.value = drift;

    // Surreal-Test: a see-through glimmer by day, a calm glow (under bloom) at night
    const calm = surrealMode();
    const shine = THREE.MathUtils.smoothstep(this.orbGlow, 0.12, 0.6);
    const material = this.orbMesh.material as THREE.MeshBasicMaterial;
    const transparent = calm ? true : ORIGINAL_DRIFT_ORB_TRANSPARENT;
    if (material.transparent !== transparent) {
      material.transparent = transparent;
      material.depthWrite = !transparent;
      material.needsUpdate = true;
    }
    material.opacity = calm ? 0.3 + 0.55 * shine : ORIGINAL_DRIFT_ORB_OPACITY;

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
      this.orbColor.copy(o.color).multiplyScalar(calm ? 0.9 + 0.25 * shine
        : ORIGINAL_DRIFT_ORB_BRIGHTNESS + this.orbGlow * ORIGINAL_DRIFT_ORB_GLOW_BOOST * pulse);
      this.orbMesh.setColorAt(i, this.orbColor);
    }
    this.orbMesh.instanceMatrix.needsUpdate = true;
    if (this.orbMesh.instanceColor) this.orbMesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.orbMesh.geometry.dispose();
    (this.orbMesh.material as THREE.Material).dispose();
    this.dust.geometry.dispose();
    (this.dust.material as THREE.Material).dispose();
  }
}

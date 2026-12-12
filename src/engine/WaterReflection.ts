import * as THREE from 'three';
import type { DreamWaterUniforms } from './shaders/dreamWaterShader';

export const reflectionLabels = { off: 'Aus', low: 'Niedrig', medium: 'Mittel', high: 'Hoch' } as const;
export type ReflectionQuality = keyof typeof reflectionLabels;

const levels = {
  low:    { scale: 0.25, maxWidth: 512, hz: 8 },
  medium: { scale: 0.40, maxWidth: 896, hz: 15 },
  high:   { scale: 0.65, maxWidth: 1440, hz: 30 }
};

/** One linear HDR view for the water at y=0. Ripples run at full speed even on cached frames. */
export class WaterReflection {
  private quality: ReflectionQuality = 'off';
  private target?: THREE.WebGLRenderTarget;
  private readonly mirror = new THREE.OrthographicCamera();
  private readonly flipUp = new THREE.Vector3(1, -1, 1);
  private readonly plane = new THREE.Vector4();
  private readonly corner = new THREE.Vector4();
  private readonly view = new THREE.Matrix4();
  private readonly lastView = new THREE.Matrix4();
  private readonly frustum = new THREE.Frustum();
  private readonly waterBounds = new THREE.Box3();
  private readonly clearColor = new THREE.Color();
  private readonly hidden: THREE.Object3D[] = [];
  private lastUpdate = -Infinity;
  private inView = false;
  private rendering = false;

  constructor(
    private readonly uniforms: DreamWaterUniforms,
    private readonly grid: THREE.IUniform<number>,
    private readonly excluded: THREE.Object3D[]
  ) {
    this.mirror.matrixAutoUpdate = false;
  }

  setQuality(quality: ReflectionQuality): void {
    if (this.quality === quality) return;
    this.quality = quality;
    if (quality === 'off') this.dispose();
    this.invalidate();
  }

  invalidate(): void {
    this.lastUpdate = -Infinity;
  }

  // The green channel only covers base-level water. Allow one texel for filtered edges.
  updateBounds(field: Uint8Array, size: number, span: number): void {
    let x0 = size, z0 = size, x1 = -1, z1 = -1;
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        if (field[4 * (z * size + x) + 1] < 100) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
    }
    const step = span / size, half = span * 0.5;
    this.waterBounds.min.set((x0 - 1) * step - half, -0.02, (z0 - 1) * step - half);
    this.waterBounds.max.set((x1 + 2) * step - half, 0.02, (z1 + 2) * step - half);
    this.invalidate();
  }

  private project(source: THREE.OrthographicCamera): void {
    const m = this.mirror;
    // Reflect the camera in world Y, then reverse local up to retain right-handed winding.
    m.matrix.makeScale(1, -1, 1).multiply(source.matrixWorld).scale(this.flipUp);
    m.matrix.decompose(m.position, m.quaternion, m.scale);
    m.updateMatrixWorld(true);
    m.near = source.near;
    m.far = source.far;
    m.projectionMatrix.copy(source.projectionMatrix);

    // Replace the orthographic near plane with world y >= 0.005. Scale against
    // the opposite frustum corner, retaining the original XY projection and zoom.
    const e = m.matrixWorld.elements;
    const p = this.plane.set(e[1], e[5], e[9], e[13] - 0.005);
    this.corner.set(Math.sign(p.x), Math.sign(p.y), 1, 1).applyMatrix4(source.projectionMatrixInverse);
    p.multiplyScalar(2 / p.dot(this.corner));
    const a = m.projectionMatrix.elements;
    a[2] = p.x;
    a[6] = p.y;
    a[10] = p.z;
    a[14] = p.w - 1;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    this.uniforms.uReflectionVP.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.OrthographicCamera,
    elapsed: number, force = false): void {
    if (this.quality === 'off' || this.rendering) return;
    const level = levels[this.quality];
    camera.updateMatrixWorld();
    this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const changed = !this.lastView.equals(this.view) || this.lastUpdate === -Infinity;
    if (changed) {
      this.lastView.copy(this.view);
      this.inView = !this.waterBounds.isEmpty()
        && this.frustum.setFromProjectionMatrix(this.view).intersectsBox(this.waterBounds);
      this.uniforms.uReflectionActive.value = this.inView;
    }
    if (!this.inView || (!force && !changed && elapsed - this.lastUpdate < 1 / level.hz)) return;

    const canvas = renderer.domElement;
    const scale = Math.min(level.scale, level.maxWidth / canvas.width);
    const width = Math.max(1, Math.round(canvas.width * scale));
    const height = Math.max(1, Math.round(canvas.height * scale));
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType });
      this.target.texture.name = 'DreamWaterReflection';
      this.uniforms.uReflectionMap.value = this.target.texture;
    } else {
      this.target.setSize(width, height);
    }
    this.project(camera);
    const previous = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    const shadows = renderer.shadowMap;
    const needsShadow = shadows.needsUpdate;
    const autoShadow = shadows.autoUpdate;
    const grid = this.grid.value;
    this.rendering = true;
    try {
      for (const obj of this.excluded) {
        if (!obj.visible) continue;
        obj.visible = false;
        this.hidden.push(obj);
      }
      this.grid.value = 0;
      shadows.needsUpdate = shadows.autoUpdate = false;
      renderer.setRenderTarget(this.target);
      // Transparent background lets the procedural sky fill empty parts of the view.
      renderer.setClearColor(0, 0);
      if (!renderer.autoClear) renderer.clear();
      renderer.render(scene, this.mirror);
      this.lastUpdate = elapsed;
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(this.clearColor, alpha);
      shadows.needsUpdate = needsShadow;
      shadows.autoUpdate = autoShadow;
      this.grid.value = grid;
      for (const obj of this.hidden) obj.visible = true;
      this.hidden.length = 0;
      this.rendering = false;
    }
  }

  dispose(): void {
    this.uniforms.uReflectionActive.value = false;
    this.uniforms.uReflectionMap.value = null;
    this.target?.dispose();
    this.target = undefined;
  }
}

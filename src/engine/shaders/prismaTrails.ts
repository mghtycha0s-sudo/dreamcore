import * as THREE from 'three';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import type { Prisma } from '../Prisma';

// Five exposures and the live frame share a 3 × 2 colour/depth atlas.
const COUNT = 5;
const INTERVAL = 0.145;
const tile = (i: number) => new THREE.Vector3(i % 3, Math.floor(i / 3), -1);

/** Save the ungraded scene while the main depth buffer is still attached.
 * The subsequent mist and GTAO passes can both swap composer targets. */
export class PrismaRenderPass extends RenderPass {
  private atlas?: THREE.WebGLRenderTarget;
  private framebuffer: WebGLFramebuffer | null = null;
  private current = 0;
  private next = 0;
  private lastTime = -1;
  private view = new THREE.Matrix4();
  followPoint: THREE.Vector3 | null = null;
  private projected = new THREE.Vector4();
  private frames = Array.from({ length: COUNT + 1 }, (_, i) => ({
    tile: tile(i), time: -Infinity, inverse: new THREE.Matrix4(), focus: new THREE.Vector4()
  }));
  readonly trailUniforms = {
    uTrailColor: { value: null as THREE.Texture | null },
    uTrailDepth: { value: null as THREE.DepthTexture | null },
    uTrailLive: { value: new THREE.Vector2() },
    uTrailFrames: { value: Array.from({ length: COUNT }, (_, i) => tile(i)) },
    uTrailReproject: { value: Array.from({ length: COUNT }, () => new THREE.Matrix4()) },
    uTrailFollow: { value: Array.from({ length: COUNT }, () => new THREE.Vector3()) },
    uTrailProjection: { value: new THREE.Vector4() }
  };

  constructor(scene: THREE.Scene, camera: THREE.Camera, private prisma: Prisma['uniforms']) {
    super(scene, camera);
  }

  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget,
                  delta: number, mask: boolean): void {
    super.render(renderer, write, read, delta, mask);
    if (this.prisma.uPrismaTrails.value <= 0) {
      if (this.atlas) this.dispose();
      return;
    }

    const gl = renderer.getContext() as WebGL2RenderingContext;
    const limit = renderer.capabilities.maxTextureSize;
    const scale = Math.min(1, Math.min(1280, limit / 3) / read.width, Math.min(720, limit / 2) / read.height);
    const w = Math.max(2, Math.floor(read.width * scale)), h = Math.max(2, Math.floor(read.height * scale));
    const fx = this.trailUniforms;
    if (!this.atlas || this.atlas.width !== w * 3 || this.atlas.height !== h * 2) {
      this.dispose();
      this.atlas = new THREE.WebGLRenderTarget(w * 3, h * 2, {
        depthTexture: new THREE.DepthTexture(w * 3, h * 2),
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter
      });
      fx.uTrailColor.value = this.atlas.texture;
      fx.uTrailDepth.value = this.atlas.depthTexture;
      renderer.setRenderTarget(this.atlas);
      this.framebuffer = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      renderer.setRenderTarget(read);
    }

    const time = this.prisma.uPrismaTrailAge.value;
    if (this.lastTime < 0 || time < this.lastTime || time - this.lastTime > 0.25) {
      for (const frame of this.frames) frame.time = -Infinity;
      this.next = time + INTERVAL;
    }
    this.lastTime = time;
    // Keep the preceding live image every 145 ms. No history ever feeds back
    // into the capture, so the echoes disappear completely at rest.
    if (time >= this.next) {
      this.current = (this.current + 1) % this.frames.length;
      this.next += INTERVAL * (1 + Math.floor((time - this.next) / INTERVAL));
    }
    const live = this.frames[this.current];
    const x = live.tile.x * w, y = live.tile.y * h;
    // WebGL2 can scale colour and depth together without a fullscreen draw.
    // The renderer still owns the read target. Restore its draw binding too.
    renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.framebuffer);
    gl.blitFramebuffer(0, 0, read.width, read.height, x, y, x + w, y + h,
      gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    renderer.setRenderTarget(read);

    const projection = this.camera.projectionMatrix;
    const e = projection.elements;
    fx.uTrailProjection.value.set(e[10], e[14], e[11], e[15]);
    fx.uTrailLive.value.set(live.tile.x, live.tile.y);
    this.view.multiplyMatrices(projection, this.camera.matrixWorldInverse);
    live.inverse.copy(this.view).invert();
    const point = this.followPoint;
    if (point) live.focus.set(point.x, point.y, point.z, 1).applyMatrix4(this.view);
    else live.focus.set(0, 0, 0, 0);
    live.time = time;
    for (let i = 0; i < COUNT; i++) {
      const past = this.frames[(this.current + COUNT - i) % this.frames.length];
      fx.uTrailFrames.value[i].copy(past.tile).setZ(Math.min(1, time - past.time));
      const transform = fx.uTrailReproject.value[i].multiplyMatrices(this.view, past.inverse);
      // The chase camera keeps the player's head centred. Carry each exposure
      // to its former position in the current view at the head's depth.
      const follow = fx.uTrailFollow.value[i].set(0, 0, 1);
      const old = past.focus;
      if (point && old.w > 0) {
        const now = this.projected.copy(old).applyMatrix4(transform);
        follow.set(old.x - now.x, old.y - now.y, now.w).divideScalar(old.w);
      }
    }
  }

  override dispose(): void {
    this.atlas?.dispose();
    this.atlas = undefined;
    this.framebuffer = null;
    this.trailUniforms.uTrailColor.value = this.trailUniforms.uTrailDepth.value = null;
    this.lastTime = -1;
  }
}

export const PRISMA_TRAILS = /* glsl */ `
  uniform float uPrismaTrails;
  uniform sampler2D uTrailDepth, uTrailColor;
  uniform vec2 uTrailLive;
  uniform vec3 uTrailFrames[${COUNT}];
  uniform mat4 uTrailReproject[${COUNT}];
  uniform vec3 uTrailFollow[${COUNT}];
  uniform vec4 uTrailProjection;

  // Recover view distance for both the orthographic and the walk camera.
  float trailDistance(float z) {
    vec4 p = uTrailProjection;
    return (p.y - z * p.w) / (p.x - z * p.z);
  }

  vec3 prismaAfterimages(vec3 scene, vec2 uv) {
    vec2 size = vec2(textureSize(uTrailDepth, 0)) / vec2(3.0, 2.0);
    vec2 pixel = clamp(floor(uv * size), vec2(0.0), size - 1.0);
    ivec2 live = ivec2(uTrailLive * size + pixel);
    float here = trailDistance(texelFetch(uTrailDepth, live, 0).r * 2.0 - 1.0);
    vec3 current = texelFetch(uTrailColor, live, 0).rgb;
    vec2 clip = (pixel + 0.5) * (2.0 / size) - 1.0;
    vec3 result = scene;
    // Older silhouettes lie behind newer ones. Never blur the live image.
    for (int i = ${COUNT - 1}; i >= 0; --i) {
      vec3 frame = uTrailFrames[i];
      float age = frame.z / ${COUNT * INTERVAL};
      if (age >= 1.0) continue;
      vec3 follow = uTrailFollow[i];
      vec2 previous = clip * follow.z + follow.xy;
      if (follow.z < 0.15 || max(abs(previous.x), abs(previous.y)) >= 1.0) continue;
      vec2 oldPixel = floor((previous * 0.5 + 0.5) * size);
      ivec2 past = ivec2(frame.xy * size + oldPixel);
      float z = texelFetch(uTrailDepth, past, 0).r * 2.0 - 1.0;
      if (z >= 1.0) continue; // Sky has no surface to leave behind.
      vec2 oldClip = (oldPixel + 0.5) * (2.0 / size) - 1.0;
      vec4 projected = uTrailReproject[i] * vec4(oldClip, z, 1.0);
      if (projected.w <= 0.0) continue;
      vec3 ndc = projected.xyz / projected.w;
      if (max(abs(ndc.x), abs(ndc.y)) >= 1.0 || abs(ndc.z) >= 1.0) continue;
      float before = trailDistance(ndc.z);
      float tolerance = 0.009 + 0.00016 * before;
      if (here + tolerance < before) continue;
      // The follow transform is only accurate near the tracked figure.
      // Don't drag distant scenery across the sky along with the player.
      float tracking = 1.0;
      float shift = length((previous - clip) * size);
      if (shift > 1.0) {
        float error = length((ndc.xy - clip) * size);
        tracking = 1.0 - smoothstep(0.13, 0.32, error / shift);
        if (tracking <= 0.0) continue;
      }

      // Check where this surface would be now if only the camera had moved.
      // A wall that still covers that point must not leave a second copy.
      vec2 checkPixel = (ndc.xy * 0.5 + 0.5) * size;
      ivec2 checkAt = ivec2(uTrailLive * size + checkPixel);
      float depth = texelFetch(uTrailDepth, checkAt, 0).r;
      // Nearest sampling alone misclassifies thin railings and oblique floors
      // when the camera moves by a fraction of a pixel. Test the footprint.
      float motion = length((ndc.xy - oldClip) * size);
      if (motion > 0.1 && trailDistance(depth * 2.0 - 1.0) > before + tolerance) {
        vec2 corner = clamp(floor(checkPixel - 0.5), vec2(0.0), size - 2.0);
        ivec2 q = ivec2(uTrailLive * size + corner);
        depth = min(min(texelFetch(uTrailDepth, q, 0).r, texelFetch(uTrailDepth, q + ivec2(1, 0), 0).r),
                    min(texelFetch(uTrailDepth, q + ivec2(0, 1), 0).r, texelFetch(uTrailDepth, q + ivec2(1), 0).r));
      }
      float there = trailDistance(depth * 2.0 - 1.0);
      float shape = smoothstep(tolerance, 3.0 * tolerance, min(there, here) - before);
      if (shape <= 0.0 && motion >= 0.9) continue;
      vec3 old = texelFetch(uTrailColor, past, 0).rgb;
      // Transparent drifting lights have no depth of their own.
      float light = smoothstep(0.095, 0.38, dot(old - current, PRISMA_Y))
                  * (1.0 - smoothstep(0.1, 0.9, motion));
      float cover = max(shape, 0.72 * light) * tracking;
      if (cover <= 0.0) continue;

      float fade = smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.14, 1.0, age));
      vec3 tint = mix(uPrismaLight, uPrismaPearl, smoothstep(0.08, 0.48, age));
      tint = mix(tint, uPrismaShade, smoothstep(0.48, 0.90, age));
      vec3 spectrum = 0.5 + 0.5 * cos(6.28 * age + vec3(0.0, 2.0944, 4.1888));
      tint = mix(tint * tint, spectrum * spectrum, 0.45);
      // Only a displaced silhouette gets a luminous inner rim. Keeping the
      // samples inside its own tile avoids seams at the edge of the frame.
      vec2 lo = max(oldPixel - 2.0, vec2(0.0)), hi = min(oldPixel + 2.0, size - 1.0);
      ivec2 a = ivec2(frame.xy * size + lo), b = ivec2(frame.xy * size + hi);
      float outer = max(max(texelFetch(uTrailDepth, ivec2(a.x, past.y), 0).r, texelFetch(uTrailDepth, ivec2(b.x, past.y), 0).r),
                        max(texelFetch(uTrailDepth, ivec2(past.x, a.y), 0).r, texelFetch(uTrailDepth, ivec2(past.x, b.y), 0).r));
      float rim = smoothstep(0.025, 0.08, trailDistance(outer * 2.0 - 1.0) - trailDistance(z));
      vec3 ghost = old * (0.33 + tint * 0.85) + tint * (0.34 + 0.42 * dot(old, PRISMA_Y));
      ghost += rim * (0.22 + 1.20 * tint);
      result = mix(result, ghost, uPrismaTrails * cover * fade * 0.76);
    }
    return result;
  }
`;

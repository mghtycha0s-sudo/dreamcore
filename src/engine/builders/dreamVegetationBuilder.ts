import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { withCloudShadow } from '../shaders/cloudShadow';

/*
 * Shared plant models: the crowns of the trees under "Natur" and the low shore
 * plants along the water. Nothing here places a plant; trees are placed by the
 * player, the shore belt by InstancedPropManager.
 *
 * `aDreamMeta` packs two normalized bytes per vertex:
 *   x = tint weight (0 = keep the baked bark/stem colour, 1 = full pastel tint)
 *   y = local wind flexibility
 */

/** One wind for every plant, advanced once per frame by InstancedPropManager. */
export const plantWind = {
  uTime: { value: 0 },
  uWindStrength: { value: 0.4 }
};

// ---------------------------------------------------------------------------
// Lightweight smooth geometry helpers
// ---------------------------------------------------------------------------

function paintPart(
  indexedOrRaw: THREE.BufferGeometry,
  lowHex: number,
  highHex: number,
  tintWeight: number,
  metaY: (tY: number) => number
): THREE.BufferGeometry {
  indexedOrRaw.computeVertexNormals();
  const geo = indexedOrRaw.index ? indexedOrRaw.toNonIndexed() : indexedOrRaw;

  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const spanY = Math.max(1e-4, max.y - min.y);

  const low = new THREE.Color(lowHex);
  const high = new THREE.Color(highHex);
  const tmp = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);
  const uvs = new Float32Array(pos.count * 2);
  const meta = new Uint8Array(pos.count * 2);
  const tw = Math.round(THREE.MathUtils.clamp(tintWeight, 0, 1) * 255);

  for (let i = 0; i < pos.count; i++) {
    const tY = THREE.MathUtils.clamp((pos.getY(i) - min.y) / spanY, 0, 1);
    const shade = THREE.MathUtils.clamp(tY * 0.65 + (norm.getY(i) * 0.5 + 0.5) * 0.35, 0, 1);
    tmp.lerpColors(low, high, shade);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
    meta[i * 2] = tw;
    meta[i * 2 + 1] = Math.round(THREE.MathUtils.clamp(metaY(tY), 0, 1) * 255);
  }

  for (const key of Object.keys(geo.attributes)) {
    if (key !== 'position' && key !== 'normal') geo.deleteAttribute(key);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aDreamMeta', new THREE.Uint8BufferAttribute(meta, 2, true));
  return geo;
}

/** Softly rounded Moon-House dome pillow (smooth normals, compact 56-tri budget). */
function softCloudDome(
  x: number, y: number, z: number,
  rx: number, ry: number, rz: number,
  tiltX: number, tiltZ: number,
  lowHex: number, highHex: number,
  swayBase: number, swaySpan = 0.25
): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 7, 5);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    const squash = py < 0 ? 0.66 : 1.0;
    pos.setXYZ(i, pos.getX(i) * rx, py * ry * squash, pos.getZ(i) * rz);
  }
  g.rotateX(tiltX).rotateZ(tiltZ).translate(x, y, z);
  return paintPart(g, lowHex, highHex, 1.0, tY => swayBase + tY * swaySpan);
}

/** Open-ended smooth tapered wood limb (10 triangles). */
function woodLimb(
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  rBottom: number, rTop: number,
  sway0 = 0, sway1 = 0.16
): THREE.BufferGeometry {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  const len = Math.hypot(dx, dy, dz);
  const g = new THREE.CylinderGeometry(rTop, rBottom, len, 5, 1, true);
  g.translate(0, len * 0.5, 0);
  const dir = new THREE.Vector3(dx, dy, dz).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  g.applyQuaternion(q);
  g.translate(x0, y0, z0);
  return paintPart(g, 0x735b64, 0xbca49c, 0.12, tY => sway0 + (sway1 - sway0) * tY);
}

// ---------------------------------------------------------------------------
// Tree crowns (base of the trunk at the origin)
// ---------------------------------------------------------------------------

/** Loose, staggered pastel blossom crown with soft layered domes above a forked stem. */
export function staggeredBlossomGeometry(): THREE.BufferGeometry {
  const shadow = 0xbbaab9;
  const highlight = 0xffffff;
  return mergeGeometries([
    woodLimb(0, 0, 0, -0.02, 0.34, 0.01, 0.035, 0.023, 0.0, 0.14),
    woodLimb(-0.02, 0.31, 0.01, -0.16, 0.48, 0.07, 0.020, 0.012, 0.12, 0.30),
    woodLimb(-0.02, 0.32, 0.01, 0.15, 0.57, -0.06, 0.021, 0.012, 0.12, 0.40),
    woodLimb(-0.02, 0.33, 0.01, -0.01, 0.71, -0.02, 0.021, 0.012, 0.14, 0.54),
    softCloudDome(-0.17, 0.49, 0.08, 0.205, 0.128, 0.19, 0.05, 0.10, shadow, highlight, 0.30, 0.22),
    softCloudDome(0.16, 0.59, -0.07, 0.23, 0.14, 0.21, -0.06, -0.09, shadow, highlight, 0.40, 0.24),
    softCloudDome(-0.02, 0.73, -0.03, 0.26, 0.155, 0.24, 0.04, 0.04, shadow, highlight, 0.54, 0.26),
    softCloudDome(0.08, 0.82, 0.09, 0.17, 0.108, 0.165, -0.04, -0.06, shadow, highlight, 0.66, 0.26)
  ], false)!;
}

/** Slender, tranquil cypress with a softly rounded spindle silhouette (~126 tris). */
export function spindleCypressGeometry(low = 0x3f676d, high = 0xafdace): THREE.BufferGeometry {
  const profile = [
    [0.0, 0.12],
    [0.078, 0.15],
    [0.126, 0.27],
    [0.132, 0.42],
    [0.115, 0.61],
    [0.088, 0.79],
    [0.054, 0.92],
    [0.022, 0.99],
    [0.0, 1.01]
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const mainSpindle = new THREE.LatheGeometry(profile, 7);

  const sideLobe = new THREE.SphereGeometry(1, 6, 4);
  sideLobe.scale(0.084, 0.24, 0.082).rotateZ(-0.06).translate(0.036, 0.42, 0.022);

  return mergeGeometries([
    woodLimb(0, 0, 0, 0, 0.17, 0, 0.030, 0.022, 0.0, 0.06),
    paintPart(mainSpindle, low, high, 1.0, tY => 0.08 + tY * 0.78),
    paintPart(sideLobe, low, high, 1.0, tY => 0.12 + tY * 0.42)
  ], false)!;
}

/** Softly flared, drooping bell-skirt tier for weeping willow canopies (sways most at its lower hanging rim). */
function willowBellSkirt(
  x: number, yBase: number, z: number,
  radius: number, height: number,
  tiltX: number, tiltZ: number,
  swayTop: number, swayRim: number,
  low: number, high: number
): THREE.BufferGeometry {
  // Smooth bell-curtain profile: rounded dome top flowing down into a soft drooping curtain rim,
  // tucked inward underneath so it reads as a lush, full weeping cascade rather than separate legs.
  const profile = [
    [0.0, 0.16],
    [0.62, 0.04],
    [0.96, 0.0],
    [1.0, 0.24],
    [0.90, 0.56],
    [0.68, 0.82],
    [0.36, 0.96],
    [0.0, 1.0]
  ].map(([r, y]) => new THREE.Vector2(r * radius, y * height));
  const bell = new THREE.LatheGeometry(profile, 9);
  bell.rotateX(tiltX).rotateZ(tiltZ).translate(x, yBase, z);
  return paintPart(bell, low, high, 1.0, tY => swayRim + (swayTop - swayRim) * tY);
}

/** Weeping willow leaning softly toward local +Z. */
export function weepingWillowGeometry(low = 0x42726f, high = 0xc3e6d6): THREE.BufferGeometry {
  return mergeGeometries([
    woodLimb(0, 0, -0.05, 0.01, 0.36, 0.02, 0.046, 0.032, 0.0, 0.08),
    woodLimb(0.01, 0.33, 0.02, 0.04, 0.62, 0.11, 0.030, 0.018, 0.08, 0.18),
    woodLimb(0.01, 0.34, 0.02, -0.13, 0.56, 0.01, 0.022, 0.013, 0.08, 0.18),
    // Layered, asymmetrically draped bell cascades hanging lowest toward +Z
    willowBellSkirt(0.05, 0.15, 0.15, 0.26, 0.52, 0.12, -0.05, 0.24, 1.0, low, high),
    willowBellSkirt(-0.13, 0.22, 0.03, 0.23, 0.46, 0.05, 0.11, 0.22, 0.92, low, high),
    willowBellSkirt(0.13, 0.26, -0.04, 0.21, 0.42, -0.04, -0.10, 0.20, 0.88, low, high),
    willowBellSkirt(0.0, 0.44, 0.06, 0.27, 0.42, 0.08, 0.02, 0.18, 0.62, low, high)
  ], false)!
    // The trunk foot sits on the middle of the tile
    .translate(0, 0, 0.05);
}

/** Bakes a pastel tint into the vertex colours, leaving bark mostly as it is. */
export function bakeTint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const tint = new THREE.Color(hex);
  const color = geo.getAttribute('color');
  const meta = geo.getAttribute('aDreamMeta');
  for (let i = 0; i < color.count; i++) {
    const w = meta ? meta.getX(i) : 1;
    color.setXYZ(i,
      color.getX(i) * (1 + (tint.r - 1) * w),
      color.getY(i) * (1 + (tint.g - 1) * w),
      color.getZ(i) * (1 + (tint.b - 1) * w));
  }
  return geo;
}

// ---------------------------------------------------------------------------
// Low shore plants
// ---------------------------------------------------------------------------

/** Curved two-segment ribbon blade with smooth analytical normals (3 triangles per blade). */
function curvedBlade(
  angle: number,
  baseRadius: number,
  height: number,
  arcOut: number,
  halfWidth: number,
  lowHex: number,
  highHex: number,
  tintWeight: number
): THREE.BufferGeometry {
  const segs = 2;
  const dx = Math.cos(angle), dz = Math.sin(angle);
  const px = -dz, pz = dx;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const meta: number[] = [];

  const low = new THREE.Color(lowHex);
  const high = new THREE.Color(highHex);
  const col = new THREE.Color();
  const tw = Math.round(THREE.MathUtils.clamp(tintWeight, 0, 1) * 255);

  const ringPoint = (t: number, side: number): [number, number, number] => {
    const r = baseRadius + arcOut * (t * 0.52 + t * t * 0.48);
    const y = height * (t - 0.15 * t * t * t);
    const w = halfWidth * (1.0 - t * 0.86) * side;
    return [dx * r + px * w, y, dz * r + pz * w];
  };

  const pushVert = (p: [number, number, number], t: number) => {
    positions.push(p[0], p[1], p[2]);
    const nx = dx * (0.35 + 0.4 * t);
    const ny = 0.85 - 0.3 * t;
    const nz = dz * (0.35 + 0.4 * t);
    const inv = 1 / Math.hypot(nx, ny, nz);
    normals.push(nx * inv, ny * inv, nz * inv);
    uvs.push(0, t);
    col.lerpColors(low, high, t);
    colors.push(col.r, col.g, col.b);
    meta.push(tw, Math.round(THREE.MathUtils.clamp(t * t, 0, 1) * 255));
  };

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    if (i === segs - 1) {
      const a = ringPoint(t0, -1), b = ringPoint(t0, 1), tip = ringPoint(1, 0);
      pushVert(a, t0); pushVert(b, t0); pushVert(tip, 1);
    } else {
      const a = ringPoint(t0, -1), b = ringPoint(t0, 1);
      const c = ringPoint(t1, -1), d = ringPoint(t1, 1);
      pushVert(a, t0); pushVert(b, t0); pushVert(c, t1);
      pushVert(c, t1); pushVert(b, t0); pushVert(d, t1);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('aDreamMeta', new THREE.Uint8BufferAttribute(new Uint8Array(meta), 2, true));
  return g;
}

/** Fountain-like tuft of arching silvery-blue shore grass blades (21 triangles). */
export function silverGrassGeometry(): THREE.BufferGeometry {
  const specs = [
    [0.15, 0.25, 0.14, 0.023],
    [1.08, 0.34, 0.18, 0.025],
    [2.02, 0.22, 0.15, 0.021],
    [2.88, 0.37, 0.20, 0.026],
    [3.76, 0.27, 0.16, 0.022],
    [4.68, 0.32, 0.18, 0.024],
    [5.54, 0.20, 0.13, 0.020]
  ] as const;
  return mergeGeometries(specs.map(([ang, h, arc, w]) =>
    curvedBlade(ang, 0.028, h, arc, w, 0x3b5c70, 0xdceffb, 1.0)), false)!;
}

/** Slender reed stalks with soft, feathery pale blossom plumes and low silvery basal blades. */
export function reedPlumesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const plumeProfile = [
    [0.0, 0.0],
    [0.025, 0.03],
    [0.040, 0.085],
    [0.034, 0.145],
    [0.018, 0.195],
    [0.0, 0.228]
  ].map(([r, y]) => new THREE.Vector2(r, y));

  const stalks = [
    [-0.04, -0.02, 0.30, -0.07, -0.04],
    [0.05, 0.01, 0.40, 0.08, 0.03],
    [-0.01, 0.05, 0.34, -0.02, 0.09]
  ] as const;

  for (const [bx, bz, stemH, leanX, leanZ] of stalks) {
    const tx = bx + leanX, tz = bz + leanZ;
    const stalk = new THREE.CylinderGeometry(0.008, 0.013, stemH, 4, 1, true);
    stalk.translate(0, stemH * 0.5, 0);
    const dir = new THREE.Vector3(leanX, stemH, leanZ).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    stalk.applyQuaternion(q).translate(bx, 0, bz);
    parts.push(paintPart(stalk, 0x426472, 0x90b3c2, 0.16, tY => tY * 0.68));

    const plume = new THREE.LatheGeometry(plumeProfile, 6);
    plume.applyQuaternion(q).translate(tx - dir.x * 0.02, stemH - 0.02, tz - dir.z * 0.02);
    parts.push(paintPart(plume, 0xcabdc4, 0xffffff, 1.0, tY => 0.66 + tY * 0.34));
  }

  parts.push(
    curvedBlade(0.6, 0.025, 0.20, 0.13, 0.019, 0x3d5f72, 0xbcd9ec, 0.25),
    curvedBlade(2.7, 0.025, 0.23, 0.14, 0.020, 0x3d5f72, 0xbcd9ec, 0.25),
    curvedBlade(4.8, 0.025, 0.18, 0.12, 0.018, 0x3d5f72, 0xbcd9ec, 0.25)
  );
  return mergeGeometries(parts, false)!;
}

// ---------------------------------------------------------------------------
// Shared wind shader (no per-plant CPU loops, no point lights)
// ---------------------------------------------------------------------------

/** Instance colours only reach the parts that `aDreamMeta.x` marks for tinting. */
const SELECTIVE_INSTANCE_COLOR_VERTEX = /* glsl */ `
#if defined( USE_COLOR_ALPHA )
  vColor = vec4( 1.0 );
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
  vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
  vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.xyz *= mix(vec3(1.0), instanceColor.xyz, aDreamMeta.x);
#endif
`;

/**
 * Plants sway in all three render forms: instanced (shore belt), batched (placed
 * trees, see BuildingBatches) and single meshes (preview and menu pictures). The
 * phase comes from where the plant stands, so neighbours never move in step.
 */
export function createWindMaterial(
  amp: number,
  speedScale: number,
  tag: string,
  params: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, ...params });
  mat.customProgramCacheKey = () => `dream-veg-${tag}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = plantWind.uTime;
    shader.uniforms.uWindStrength = plantWind.uWindStrength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aDreamMeta;
        uniform float uTime;
        uniform float uWindStrength;`)
      .replace('#include <color_vertex>', SELECTIVE_INSTANCE_COLOR_VERTEX)
      .replace('#include <project_vertex>', /* glsl */ `
        vec4 mvPosition = vec4( transformed, 1.0 );
        mat4 plantPose = modelMatrix;
        #ifdef USE_BATCHING
          mvPosition = batchingMatrix * mvPosition;
          plantPose = modelMatrix * batchingMatrix;
        #endif
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          plantPose = modelMatrix * instanceMatrix;
        #endif
        float phase = plantPose[3][0] * 1.63 + plantPose[3][2] * 1.29;
        float speed = (${speedScale.toFixed(2)}) * (0.75 + uWindStrength * 1.15);
        float gust = sin(uTime * speed + phase) * (${amp.toFixed(4)} * (0.38 + uWindStrength));
        mvPosition.x += gust * aDreamMeta.y;
        mvPosition.z += cos(uTime * speed * 0.82 + phase * 1.17) * gust * 0.68 * aDreamMeta.y;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
      `);
  };
  return withCloudShadow(mat);
}

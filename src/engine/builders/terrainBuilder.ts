import * as THREE from 'three';
import {
  HALF_GRID,
  PlacedBuilding,
  WaterCellType,
  cellIndex,
  gridToWorldCenter,
  isInsideGrid,
  terraceTopY,
  GRID_SIZE as GRID_SIZE_LOCAL
} from '../../state/worldState';
import {
  DEFAULT_WORLD_PRESET, basinChannelZ, getRiverCenterWorldX, getRiverHalfWidth,
  isBasinChannelAt, isNaturalWaterAt, riverDistanceAt, type WorldPresetId
} from '../../state/worldPresets';
import { getBuildingDefinition, getEffectiveFootprint } from '../buildingRegistry';
import { fbm2D } from '../../utils/prng';
import { filmGlowFx } from '../shaders/filmGlow';

// The floating island: 40×40 buildable meadow plus a 6-unit rim of crags.
export const TERRAIN_SPAN = 52; // World [-26, +26]
/** The costly meadow shader runs after the buildings, so it skips the pixels they hide. */
export const TERRAIN_RENDER_ORDER = 0.4;
export const ISLAND_HALF = TERRAIN_SPAN / 2;
export const TERRAIN_SEGMENTS = 104; // 0.5 world unit per vertex
export const ISLAND_BOTTOM = -4.2;
export const MOISTURE_TEX_SIZE = TERRAIN_SEGMENTS; // 0.5 world unit per texel
export const DRY_LAND_HEIGHT = 0.22;

export interface TerrainSystemData {
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  moistureTexture: THREE.DataTexture;
  moistureBuffer: Uint8Array;
}

export function createMoistureDataTexture(): {
  texture: THREE.DataTexture;
  buffer: Uint8Array;
} {
  const buffer = new Uint8Array(MOISTURE_TEX_SIZE * MOISTURE_TEX_SIZE * 4);
  const texture = new THREE.DataTexture(
    buffer,
    MOISTURE_TEX_SIZE,
    MOISTURE_TEX_SIZE,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.flipY = false;
  texture.needsUpdate = true;
  return { texture, buffer };
}

function blurSeparable(src: Float32Array, tmp: Float32Array, dst: Float32Array): void {
  const N = MOISTURE_TEX_SIZE;
  // Horizontal [0.22, 0.56, 0.22]
  for (let z = 0; z < N; z++) {
    const row = z * N;
    for (let x = 0; x < N; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < N - 1 ? x + 1 : N - 1;
      tmp[row + x] = src[row + xm] * 0.22 + src[row + x] * 0.56 + src[row + xp] * 0.22;
    }
  }
  // Vertical [0.22, 0.56, 0.22]
  for (let z = 0; z < N; z++) {
    const zm = (z > 0 ? z - 1 : 0) * N;
    const zc = z * N;
    const zp = (z < N - 1 ? z + 1 : N - 1) * N;
    for (let x = 0; x < N; x++) {
      dst[zc + x] = tmp[zm + x] * 0.22 + tmp[zc + x] * 0.56 + tmp[zp + x] * 0.22;
    }
  }
}

const moistureKernel: { dx: number; dz: number; value: number }[] = [];
for (let dz = -4; dz <= 4; dz++) {
  for (let dx = -4; dx <= 4; dx++) {
    const falloff = 1 - Math.hypot(dx, dz) / 3.85;
    if (falloff > 0) moistureKernel.push({ dx, dz, value: falloff ** 1.25 });
  }
}

export function updateTerrainAndMoisture(
  terrainGeometry: THREE.BufferGeometry,
  moistureTexture: THREE.DataTexture,
  moistureBuffer: Uint8Array,
  waterMask: WaterCellType[],
  buildings: PlacedBuilding[],
  preset: WorldPresetId = DEFAULT_WORLD_PRESET
): void {
  const N = MOISTURE_TEX_SIZE;
  const rawWater = new Float32Array(N * N);
  const waterTypeGrid = new Uint8Array(N * N); // 0=dry, 1=natural stream/basin, 2=dug channel
  const shoreDistance = new Float32Array(N * N);
  const moistureField = new Float32Array(N * N);
  const smoothWater = new Float32Array(N * N);
  const tmpBuf = new Float32Array(N * N);

  // 1. Sample water mask on the moisture grid (0.5 world unit resolution)
  for (let tz = 0; tz < N; tz++) {
    const worldZ = ((tz + 0.5) / N - 0.5) * TERRAIN_SPAN;

    for (let tx = 0; tx < N; tx++) {
      const worldX = ((tx + 0.5) / N - 0.5) * TERRAIN_SPAN;
      const idx = tz * N + tx;

      const gx = Math.floor(worldX + HALF_GRID);
      const gz = Math.floor(worldZ + HALF_GRID);

      if (isInsideGrid(gx, gz)) {
        const cellVal = waterMask[cellIndex(gx, gz)];
        if (cellVal > 0) {
          rawWater[idx] = 1.0;
          waterTypeGrid[idx] = cellVal;
        }
      } else if (isNaturalWaterAt(worldX, worldZ, preset)) {
        // The stream keeps flowing through the rim until it spills off the island edge.
        rawWater[idx] = 1.0;
        waterTypeGrid[idx] = 1;
      }
    }
  }

  // 2. Smooth water field (one separable pass preserves one-tile canals) for sloped river/canal banks & shoreline foam
  blurSeparable(rawWater, tmpBuf, smoothWater);


  // Distance inside the wet area in half-tile texels. Two sweeps distinguish a
  // one-tile canal from the deep main channel even where both have full coverage.
  for (let i = 0; i < rawWater.length; i++) shoreDistance[i] = rawWater[i] * 8;
  for (const step of [1, -1]) {
    const start = step === 1 ? 0 : N - 1;
    for (let z = start; z >= 0 && z < N; z += step) {
      for (let x = start; x >= 0 && x < N; x += step) {
        const i = z * N + x;
        let d = shoreDistance[i];
        if (x !== start) d = Math.min(d, shoreDistance[i - step] + 1);
        if (z !== start) d = Math.min(d, shoreDistance[i - N * step] + 1);
        shoreDistance[i] = d;
      }
    }
  }

  // 3. Radial moisture scatter on a coarse 1-unit grid (radius = 3.8 tiles), then upsample & smooth
  const C = TERRAIN_SPAN;
  const coarseMoisture = new Float32Array(C * C);


  for (let cz = 0; cz < C; cz++) {
    const worldZ = cz - C * 0.5 + 0.5;

    for (let cx = 0; cx < C; cx++) {
      const worldX = cx - C * 0.5 + 0.5;
      const gx = Math.floor(worldX + HALF_GRID);
      const gz = Math.floor(worldZ + HALF_GRID);

      let isWater = false;
      if (isInsideGrid(gx, gz)) {
        isWater = waterMask[cellIndex(gx, gz)] > 0;
      } else {
        isWater = isNaturalWaterAt(worldX, worldZ, preset);
      }

      if (!isWater) continue;

      for (const { dx, dz, value } of moistureKernel) {
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nx >= C || nz < 0 || nz >= C) continue;
        const i = nz * C + nx;
        if (value > coarseMoisture[i]) coarseMoisture[i] = value;
      }
    }
  }

  // Inject moisture from buildings that specify providesMoisture > 0
  for (const b of buildings) {
    const def = getBuildingDefinition(b.type);
    if (!def || !def.providesMoisture || def.providesMoisture <= 0) continue;
    const fp = getEffectiveFootprint(def, b.rotation);
    const center = gridToWorldCenter(b.gridX, b.gridZ, fp.w, fp.d);
    const bRadius = def.providesMoisture;
    const bCeil = Math.ceil(bRadius) + 1;
    const bcx = Math.floor(center.x + C * 0.5);
    const bcz = Math.floor(center.z + C * 0.5);

    for (let dz = -bCeil; dz <= bCeil; dz++) {
      const nz = bcz + dz;
      if (nz < 0 || nz >= C) continue;
      for (let dx = -bCeil; dx <= bCeil; dx++) {
        const nx = bcx + dx;
        if (nx < 0 || nx >= C) continue;
        const wx = nx - C * 0.5 + 0.5;
        const wz = nz - C * 0.5 + 0.5;
        const dist = Math.hypot(wx - center.x, wz - center.z);
        if (dist <= bRadius) {
          const val = Math.pow(1.0 - dist / bRadius, 1.15) * 0.92;
          const nIdx = nz * C + nx;
          if (val > coarseMoisture[nIdx]) {
            coarseMoisture[nIdx] = val;
          }
        }
      }
    }
  }

  // Upsample coarse moisture onto the fine grid with bilinear interpolation + smooth pass
  for (let tz = 0; tz < N; tz++) {
    const fz = ((tz + 0.5) / N) * C - 0.5;
    const z0 = Math.max(0, Math.min(C - 1, Math.floor(fz)));
    const z1 = Math.max(0, Math.min(C - 1, z0 + 1));
    const wz = Math.max(0, Math.min(1, fz - z0));

    for (let tx = 0; tx < N; tx++) {
      const fx = ((tx + 0.5) / N) * C - 0.5;
      const x0 = Math.max(0, Math.min(C - 1, Math.floor(fx)));
      const x1 = Math.max(0, Math.min(C - 1, x0 + 1));
      const wx = Math.max(0, Math.min(1, fx - x0));

      const v00 = coarseMoisture[z0 * C + x0];
      const v10 = coarseMoisture[z0 * C + x1];
      const v01 = coarseMoisture[z1 * C + x0];
      const v11 = coarseMoisture[z1 * C + x1];

      const v0 = v00 * (1 - wx) + v10 * wx;
      const v1 = v01 * (1 - wx) + v11 * wx;
      moistureField[tz * N + tx] = v0 * (1 - wz) + v1 * wz;
    }
  }

  blurSeparable(moistureField, tmpBuf, moistureField);

  // 4. Write RGBA DataTexture
  for (let i = 0; i < N * N; i++) {
    const o = i * 4;
    moistureBuffer[o] = Math.round(Math.max(0, Math.min(1, moistureField[i])) * 255);
    moistureBuffer[o + 1] = Math.round(Math.max(0, Math.min(1, smoothWater[i])) * 255);
    moistureBuffer[o + 2] = Math.round(Math.max(Math.min(1, shoreDistance[i] / 6),
      waterTypeGrid[i] === 2 ? 0.52 * smoothWater[i] : 0) * 255);
    moistureBuffer[o + 3] = 255;
  }
  moistureTexture.needsUpdate = true;

  // 5. Update Terrain Vertex Heights
  const posAttr = terrainGeometry.attributes.position as THREE.BufferAttribute;
  const vertCount = posAttr.count;

  let relief = terrainGeometry.userData.dryRelief as Float32Array | undefined;
  if (!relief || terrainGeometry.userData.reliefPreset !== preset) {
    relief = new Float32Array(vertCount);
    for (let i = 0; i < vertCount; i++) relief[i] = dreamRelief(posAttr.getX(i), posAttr.getZ(i), preset);
    terrainGeometry.userData.dryRelief = relief;
    terrainGeometry.userData.reliefPreset = preset;
  }

  // Each mesh vertex sits at the corner of four moisture texels.
  const stride = TERRAIN_SEGMENTS + 1;
  for (let i = 0; i < vertCount; i++) {
    const x = i % stride, z = Math.floor(i / stride);
    const x0 = Math.max(0, x - 1), x1 = Math.min(N - 1, x);
    const row0 = Math.max(0, z - 1) * N, row1 = Math.min(N - 1, z) * N;
    const sw = (smoothWater[row0 + x0] + smoothWater[row0 + x1]
      + smoothWater[row1 + x0] + smoothWater[row1 + x1]) * 0.25;
    const isNatural = waterTypeGrid[row0 + x0] === 1;
    // Rolling hills calm down near water so banks stay soft and buildable.
    const dry = 1 - 0.75 * THREE.MathUtils.smoothstep(moistureField[row1 + x1], 0.05, 0.6);
    let y = DRY_LAND_HEIGHT + dry * relief[i];

    // Carve the deep stream, the basin and dug channels smoothly below the water plane (y = 0)
    if (sw > 0.01) {
      // Half coverage is the common land/water contour, also used by the foam shader.
      const lip = THREE.MathUtils.smoothstep(sw, 0.10, 0.50);
      const bed = THREE.MathUtils.smoothstep(sw, 0.50, isNatural ? 0.98 : 0.61);
      y = y * (1 - lip) - (isNatural ? 0.62 : 0.43) * bed;
    }

    posAttr.setY(i, y);
  }

  // Foundations are graded independently of the river/moisture rebuild.
  let natural = terrainGeometry.userData.naturalHeight as Float32Array | undefined;
  if (!natural) terrainGeometry.userData.naturalHeight = natural = new Float32Array(vertCount);
  for (let i = 0; i < vertCount; i++) natural[i] = posAttr.getY(i);
  gradeBuildingPads(terrainGeometry, buildings);
}

// Volcano on the back rim: pink, cratered, partly cut by the island edge.
export const VOLCANO = { x: 7.5, z: -23.0, radius: 5.2, height: 5.4 };

const MOUNTAIN_PEAKS = [
  [-17.2, -23.6, 6.8, 8.3], [0.2, -24.8, 4.1, 7.5], [19.9, -23.5, 6.5, 11],
  [24.5, -12.0, 5.0, 8.1], [24.7, 7.0, 4.5, 6.0], [-24.6, -8.1, 4.6, 6.8]
] as const;

function dreamRelief(wx: number, wz: number, preset: WorldPresetId): number {
  // Gentle rolling meadow hills inside the buildable square.
  const hills = 0.09 * (Math.sin(wx * 0.31 + 1.3) * Math.sin(wz * 0.27 - 0.4) + 1)
    + 0.08 * fbm2D(wx * 0.18, wz * 0.18, 2, 311);

  // Crags rise beyond the grid. The rim facing the default camera (+z, -x) stays a
  // low rocky lip so the layered earth edge reads clearly; the back rim climbs high.
  const edge = Math.max(Math.abs(wx), Math.abs(wz)) - HALF_GRID;
  const rim = THREE.MathUtils.smoothstep(edge, -0.5, 3.5);
  const backness = THREE.MathUtils.smoothstep(-wz + wx * 0.6, 6, 26);
  const ridged = 1 - Math.abs(fbm2D(wx * 0.33, wz * 0.33, 3, 77) * 2 - 1);
  const crag = Math.pow(ridged, 2.2) * (0.7 + backness * 3.4) + fbm2D(wx * 0.9, wz * 0.9, 2, 19) * 0.35;
  if (preset === 'lakes' || preset === 'custom') return hills * 0.65 + rim * crag * 0.26;
  let relief = hills + rim * crag;
  if (preset === 'mountains' && edge > 0) {
    let peak = 0;
    for (const [x, z, radius, height] of MOUNTAIN_PEAKS) {
      const falloff = Math.max(0, 1 - Math.hypot(wx - x, wz - z) / radius);
      peak = Math.max(peak, height * Math.pow(falloff, 0.8));
    }
    relief += rim * (crag * 0.5 + peak * (0.78 + ridged * 0.34));
  }

  // Pink volcano with a crater
  const dv = Math.hypot(wx - VOLCANO.x, wz - VOLCANO.z) / VOLCANO.radius;
  if (dv < 1) {
    const cone = Math.pow(1 - dv, 1.35) * VOLCANO.height;
    const crater = THREE.MathUtils.smoothstep(0.24, 0.0, dv) * 1.6;
    relief = Math.max(relief, cone - crater);
  }

  // Keep the stream valley open where it cuts through the rim.
  const toRiver = Math.abs(wx - getRiverCenterWorldX(wz, preset)) - getRiverHalfWidth(wz, preset);
  const valley = THREE.MathUtils.smoothstep(toRiver, 0.5, 4.5);
  return relief * (edge > -2 ? 0.25 + 0.75 * valley : 1);
}

export function gradeBuildingPads(geometry: THREE.BufferGeometry, buildings: PlacedBuilding[]): void {
  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  const natural: Float32Array = geometry.userData.naturalHeight;
  const previous: number[] = geometry.userData.padVertices ?? [];
  for (const i of previous) posAttr.setY(i, natural[i]);
  previous.length = 0;
  const spacing = TERRAIN_SPAN / TERRAIN_SEGMENTS;
  for (const b of buildings) {
    const def = getBuildingDefinition(b.type);
    if (!def || def.placementRule === 'water') continue;
    const fp = getEffectiveFootprint(def, b.rotation);
    const left = (b.gridX - HALF_GRID + TERRAIN_SPAN / 2) / spacing;
    const top = (b.gridZ - HALF_GRID + TERRAIN_SPAN / 2) / spacing;
    for (let z = top; z <= top + fp.d / spacing; z++) {
      for (let x = left; x <= left + fp.w / spacing; x++) {
        const i = z * (TERRAIN_SEGMENTS + 1) + x;
        // Preserve the slopes at docks and the edges of irrigation channels.
        if (natural[i] <= DRY_LAND_HEIGHT) continue;
        posAttr.setY(i, DRY_LAND_HEIGHT);
        previous.push(i);
      }
    }
  }
  geometry.userData.padVertices = previous;
  posAttr.needsUpdate = true;
  // Central differences on the regular height grid avoid traversing all 74k faces per brush stamp.
  const stride = TERRAIN_SEGMENTS + 1;
  const normal = geometry.attributes.normal as THREE.BufferAttribute;
  for (let z = 0; z < stride; z++) {
    const lo = Math.max(0, z - 1), hi = Math.min(TERRAIN_SEGMENTS, z + 1);
    for (let x = 0; x < stride; x++) {
      const left = Math.max(0, x - 1), right = Math.min(TERRAIN_SEGMENTS, x + 1);
      const nx = (posAttr.getY(z * stride + left) - posAttr.getY(z * stride + right)) / ((right - left) * spacing);
      const nz = (posAttr.getY(lo * stride + x) - posAttr.getY(hi * stride + x)) / ((hi - lo) * spacing);
      const length = Math.sqrt(nx * nx + 1 + nz * nz);
      normal.setXYZ(z * stride + x, nx / length, 1 / length, nz / length);
    }
  }
  normal.needsUpdate = true;
}

// Sample the same two triangles as PlaneGeometry, including canal slopes.
export function terrainHeightAt(geometry: THREE.BufferGeometry, x: number, z: number): number {
  const scale = TERRAIN_SEGMENTS / TERRAIN_SPAN;
  const u = THREE.MathUtils.clamp((x + TERRAIN_SPAN / 2) * scale, 0, TERRAIN_SEGMENTS - 0.001);
  const v = THREE.MathUtils.clamp((z + TERRAIN_SPAN / 2) * scale, 0, TERRAIN_SEGMENTS - 0.001);
  const stride = TERRAIN_SEGMENTS + 1;
  const corner = Math.floor(v) * stride + Math.floor(u);
  const dx = u % 1, dz = v % 1;
  const pos = geometry.attributes.position;
  const right = pos.getY(corner + 1), below = pos.getY(corner + stride);
  if (dx + dz <= 1) return (1 - dx - dz) * pos.getY(corner) + dx * right + dz * below;
  return (dx + dz - 1) * pos.getY(corner + stride + 1) + (1 - dz) * right + (1 - dx) * below;
}

// Alpha in the existing moisture texture holds contact shade for land and water.
export function updateContactShade(texture: THREE.DataTexture, buffer: Uint8Array, buildings: PlacedBuilding[]): void {
  const n = MOISTURE_TEX_SIZE, scale = n / TERRAIN_SPAN;
  for (let i = 3; i < buffer.length; i += 4) buffer[i] = 255;
  for (const b of buildings) {
    const def = getBuildingDefinition(b.type);
    // A railing is too slight to darken its whole tile
    if (!def || b.type === 'park_fence' || b.type === 'park_lantern') continue;
    const fp = getEffectiveFootprint(def, b.rotation);
    const center = gridToWorldCenter(b.gridX, b.gridZ, fp.w, fp.d);
    const cx = (center.x + TERRAIN_SPAN / 2) * scale - 0.5;
    const cz = (center.z + TERRAIN_SPAN / 2) * scale - 0.5;
    for (let z = Math.max(0, Math.floor(cz - fp.d * scale / 2 - 1)); z <= Math.min(n - 1, cz + fp.d * scale / 2 + 1); z++) {
      for (let x = Math.max(0, Math.floor(cx - fp.w * scale / 2 - 1)); x <= Math.min(n - 1, cx + fp.w * scale / 2 + 1); x++) {
        const dx = Math.max(0, Math.abs(x - cx) / scale - fp.w * 0.34);
        const dz = Math.max(0, Math.abs(z - cz) / scale - fp.d * 0.34);
        const shade = 0.63 + 0.37 * THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 0, 0.53);
        const i = 4 * (z * n + x) + 3;
        buffer[i] = Math.min(buffer[i], Math.round(shade * 255));
      }
    }
  }
  texture.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Diorama frame: layered earth edges and the waterfall into nothing
// ---------------------------------------------------------------------------

export interface WaterfallSpan {
  x0: number; x1: number; z0: number; z1: number;
  /** Outward normal of the edge the water spills over. */
  nx: number; nz: number;
}

/** Where the natural stream leaves the island. */
export function getWaterfallSpans(preset: WorldPresetId = DEFAULT_WORLD_PRESET): WaterfallSpan[] {
  if (preset === 'lakes' || preset === 'custom') return [];
  const spans: WaterfallSpan[] = [];
  for (const z of [-ISLAND_HALF, ISLAND_HALF]) {
    const c = getRiverCenterWorldX(z, preset), hw = getRiverHalfWidth(z, preset);
    const x0 = Math.max(-ISLAND_HALF, c - hw), x1 = Math.min(ISLAND_HALF, c + hw);
    if (x1 > x0) spans.push({ x0, x1, z0: z, z1: z, nx: 0, nz: Math.sign(z) });
  }
  return spans;
}

const SKIRT_VERT_HEAD = /* glsl */ `
  attribute float aTop;
  attribute float aWater;
  varying float vTop;
  varying float vWater;
  varying vec3 vSkirtPos;
`;

/**
 * Vertical walls around the island showing grass, topsoil, ochre and violet rock
 * strata. Where the stream reaches the edge the wall turns into falling water.
 */
export function buildIslandSkirt(terrainGeometry: THREE.BufferGeometry, timeUniform: { value: number }, preset: WorldPresetId): THREE.Mesh {
  const pos = terrainGeometry.attributes.position as THREE.BufferAttribute;
  const stride = TERRAIN_SEGMENTS + 1;
  const vertices: number[] = [], tops: number[] = [], water: number[] = [], normals: number[] = [];
  const edges: { idx: (i: number) => number; n: [number, number, number] }[] = [
    { idx: i => i, n: [0, 0, -1] },                                         // north (z = -26)
    { idx: i => i * stride + TERRAIN_SEGMENTS, n: [1, 0, 0] },              // east
    { idx: i => TERRAIN_SEGMENTS * stride + (TERRAIN_SEGMENTS - i), n: [0, 0, 1] }, // south
    { idx: i => (TERRAIN_SEGMENTS - i) * stride, n: [-1, 0, 0] }            // west
  ];
  for (const { idx, n } of edges) {
    for (let i = 0; i < TERRAIN_SEGMENTS; i++) {
      const a = idx(i), b = idx(i + 1);
      const ax = pos.getX(a), az = pos.getZ(a), bx = pos.getX(b), bz = pos.getZ(b);
      const aw = isNaturalWaterAt(ax, az, preset) ? 1 : 0, bw = isNaturalWaterAt(bx, bz, preset) ? 1 : 0;
      const at = aw ? Math.max(0, pos.getY(a)) : pos.getY(a);
      const bt = bw ? Math.max(0, pos.getY(b)) : pos.getY(b);
      const ab = ISLAND_BOTTOM - 0.35 * fbm2D(ax * 0.7, az * 0.7, 2, 5);
      const bb = ISLAND_BOTTOM - 0.35 * fbm2D(bx * 0.7, bz * 0.7, 2, 5);
      const A = [ax, at, az, at, aw], AB = [ax, ab, az, at, aw];
      const B = [bx, bt, bz, bt, bw], BB = [bx, bb, bz, bt, bw];
      // Wind each triangle so its front face points outward (n).
      for (const tri of [[A, AB, B], [B, AB, BB]]) {
        const [p, q, r] = tri;
        const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
        const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
        const cx = uy * vz - uz * vy, cz = ux * vy - uy * vx;
        const ordered = cx * n[0] + cz * n[2] >= 0 ? tri : [p, r, q];
        for (const [x, y, z, top, w] of ordered) {
          vertices.push(x, y, z);
          tops.push(top);
          water.push(w);
          normals.push(...n);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aTop', new THREE.Float32BufferAttribute(tops, 1));
  geo.setAttribute('aWater', new THREE.Float32BufferAttribute(water, 1));

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SKIRT_VERT_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTop = aTop; vWater = aWater; vSkirtPos = position;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        varying float vTop;
        varying float vWater;
        varying vec3 vSkirtPos;
        float skh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float skn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(skh(i), skh(i + vec2(1, 0)), u.x), mix(skh(i + vec2(0, 1)), skh(i + vec2(1, 1)), u.x), u.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float along = vSkirtPos.x + vSkirtPos.z;
        float depth = vTop - vSkirtPos.y + (skn(vec2(along * 1.3, 0.0)) - 0.5) * 0.25;
        vec3 strata;
        if (depth < 0.12) strata = vec3(0.26, 0.45, 0.22);
        else if (depth < 0.55) strata = vec3(0.30, 0.20, 0.15);
        else if (depth < 1.25) strata = mix(vec3(0.46, 0.30, 0.22), vec3(0.54, 0.36, 0.26), skn(vec2(along * 2.0, depth * 4.0)));
        else if (depth < 1.45) strata = vec3(0.36, 0.25, 0.22);
        else if (depth < 2.6) strata = mix(vec3(0.42, 0.33, 0.36), vec3(0.36, 0.30, 0.38), skn(vec2(along * 0.8, depth * 2.0)));
        else strata = vec3(0.22, 0.19, 0.27);
        strata *= 0.85 + 0.3 * skn(vec2(along * 6.0, vSkirtPos.y * 6.0));
        // Darken toward the bottom so the island fades into the void.
        strata *= mix(0.45, 1.0, smoothstep(${ISLAND_BOTTOM.toFixed(2)}, -0.5, vSkirtPos.y));
        if (vWater > 0.5) {
          float fall = skn(vec2(along * 9.0, vSkirtPos.y * 1.5 + uTime * 2.4));
          float streak = smoothstep(0.45, 0.85, fall);
          vec3 waterCol = mix(vec3(0.16, 0.42, 0.50), vec3(0.85, 0.95, 1.0), streak * 0.8);
          strata = mix(strata, waterCol, smoothstep(0.0, 0.1, vWater));
        }
        diffuseColor.rgb = strata;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vWater > 0.5) totalEmissiveRadiance += vec3(0.05, 0.14, 0.18);`);
  };
  mat.customProgramCacheKey = () => 'dream-island-skirt-v1';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'IslandEarthEdge';
  mesh.receiveShadow = true;
  return mesh;
}

/** Translucent water sheets falling from the island edge into the void below. */
export function buildWaterfallSheets(timeUniform: { value: number }, preset: WorldPresetId): THREE.Mesh[] {
  const spans = getWaterfallSpans(preset);
  if (!spans.length) return [];
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform, ...filmGlowFx },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform bool uFilmGlow;
      uniform float uFilmNight;
      varying vec2 vUv;
      float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y); }
      void main() {
        float fall = n(vec2(vUv.x * 14.0, vUv.y * 6.0 + uTime * 1.8)) * 0.6 + n(vec2(vUv.x * 30.0, vUv.y * 12.0 + uTime * 3.1)) * 0.4;
        float edges = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        // Water thins into glowing mist the further it falls (vUv.y = 1 at the lip).
        float body = smoothstep(0.0, 0.75, vUv.y);
        float alpha = edges * (0.25 + 0.55 * smoothstep(0.35, 0.8, fall)) * body;
        vec3 col = mix(vec3(0.95, 0.75, 0.95), vec3(0.75, 0.92, 1.0), vUv.y) * (0.9 + 0.6 * fall);
        if (uFilmGlow) {
          // Keep the fine strands legible against a much darker night sky.
          col *= mix(vec3(0.92, 0.96, 1.0), vec3(0.29, 0.46, 0.74), uFilmNight);
          col *= 0.78 + 0.34 * smoothstep(0.36, 0.74, fall);
        }
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
  return spans.map(span => {
    const width = Math.hypot(span.x1 - span.x0, span.z1 - span.z0);
    const fallHeight = 9.0;
    const geo = new THREE.PlaneGeometry(width, fallHeight);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((span.x0 + span.x1) / 2 + span.nx * 0.06, -fallHeight / 2 + 0.02, (span.z0 + span.z1) / 2 + span.nz * 0.06);
    mesh.rotation.y = Math.atan2(span.nx, span.nz);
    mesh.renderOrder = 2;
    mesh.userData.noAO = true;
    mesh.name = 'WaterfallIntoNothing';
    return mesh;
  });
}

export function buildTerrainMeshes(
  terrainMaterial: THREE.Material,
  waterMaterial: THREE.Material
): { terrainMesh: THREE.Mesh; waterMesh: THREE.Mesh } {
  const terrainGeo = new THREE.PlaneGeometry(
    TERRAIN_SPAN,
    TERRAIN_SPAN,
    TERRAIN_SEGMENTS,
    TERRAIN_SEGMENTS
  );
  terrainGeo.rotateX(-Math.PI / 2);
  // Shared terrain shader. Zero marks natural slopes and horizontal ground.
  terrainGeo.setAttribute('aWallHeight', new THREE.Uint8BufferAttribute(new Uint8Array(terrainGeo.attributes.position.count), 1, true));

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMaterial);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  terrainMesh.renderOrder = TERRAIN_RENDER_ORDER;
  terrainMesh.name = 'DreamMeadowTerrain';

  const waterGeo = new THREE.PlaneGeometry(TERRAIN_SPAN, TERRAIN_SPAN, 52, 52);
  waterGeo.rotateX(-Math.PI / 2);

  const waterMesh = new THREE.Mesh(waterGeo, waterMaterial);
  waterMesh.position.y = 0.0;
  waterMesh.renderOrder = 1;
  waterMesh.name = 'DreamWaterSurface';
  waterMesh.userData.noAO = true;

  return { terrainMesh, waterMesh };
}

// ---------------------------------------------------------------------------
// Buildable terraces, raised streams and their waterfalls
// ---------------------------------------------------------------------------

const TERRACE_STEP_Y = terraceTopY(1) - terraceTopY(0);
/** Water surface of a stream on the given terrace level (level 0 = the main water plane). */
export function waterSurfaceY(level: number): number {
  return level * TERRACE_STEP_Y;
}
/** Bed of a raised stream, under its surface. */
const BED_DEPTH = 0.2;

/** Only level-0 water is carved into the base meadow; raised streams live on their terraces. */
export function baseWaterMask(levelMask: number[], waterMask: WaterCellType[]): WaterCellType[] {
  return waterMask.map((v, i) => (levelMask[i] > 0 ? 0 : v)) as WaterCellType[];
}

interface CellInfo { level: number; water: boolean }
function cellInfo(levelMask: number[], waterMask: WaterCellType[], gx: number, gz: number): CellInfo {
  if (!isInsideGrid(gx, gz)) return { level: 0, water: false };
  const i = cellIndex(gx, gz);
  return { level: levelMask[i], water: waterMask[i] > 0 };
}
/** Visible surface: meadow top, or water surface. */
function surfaceY(c: CellInfo): number {
  return c.water ? waterSurfaceY(c.level) : terraceTopY(c.level);
}
/** Solid top used for terrace walls: meadow top or stream bed (level 0 water is carved deep). */
function solidTopY(c: CellInfo): number {
  if (!c.water) return terraceTopY(c.level);
  return c.level > 0 ? waterSurfaceY(c.level) - BED_DEPTH : -0.45;
}

const SIDE_DIRS = [
  { dx: 0, dz: -1 }, { dx: 1, dz: 0 }, { dx: 0, dz: 1 }, { dx: -1, dz: 0 }
] as const;

/** Bake world X/Z velocity once per terrain edit. One texel per tile, including the island rim. */
export function updateWaterFlow(
  texture: THREE.DataTexture, levelMask: number[], waterMask: WaterCellType[], preset: WorldPresetId
): void {
  const data = texture.image.data as Uint8Array;
  data.fill(128); // Exactly still on land, in pools and in ditches without an outlet.
  const write = (x: number, z: number, dx: number, dz: number, speed: number) => {
    const i = 2 * (Math.floor(z + ISLAND_HALF) * TERRAIN_SPAN + Math.floor(x + ISLAND_HALF));
    const scale = 127 * speed / Math.hypot(dx, dz);
    data[i] = 128 + Math.round(dx * scale);
    data[i + 1] = 128 + Math.round(dz * scale);
  };

  // The river runs from the volcano (-Z) to the front lip (+Z). Sample
  // the same centre lines that carve the map, including the basin's outlet.
  if (preset === 'river' || preset === 'mountains') {
    for (let z = -ISLAND_HALF + 0.5; z < ISLAND_HALF; z++) {
      const width = getRiverHalfWidth(z, preset);
      const slope = getRiverCenterWorldX(z + 0.5, preset) - getRiverCenterWorldX(z - 0.5, preset);
      for (let x = -ISLAND_HALF + 0.5; x < ISLAND_HALF; x++) {
        const gx = Math.floor(x + HALF_GRID), gz = Math.floor(z + HALF_GRID);
        if (isInsideGrid(gx, gz) && waterMask[cellIndex(gx, gz)] !== 1) continue;
        const offset = riverDistanceAt(x, z, preset) / width;
        if (offset <= 1) write(x, z, slope, 1, 0.95 - 0.28 * offset * offset);
        else if (preset === 'river' && isBasinChannelAt(x, z)) {
          write(x, z, 1, basinChannelZ(x + 0.5) - basinChannelZ(x - 0.5), 0.53);
        }
      }
    }
  }

  // Trace dug channels backwards from natural water and terrace drops.
  // Each upstream tile points to a connected neighbour closer to an outlet.
  const queue: number[] = [];
  const routed = new Uint8Array(waterMask.length);
  const route = (gx: number, gz: number, dx: number, dz: number) => {
    const i = cellIndex(gx, gz);
    const { x, z } = gridToWorldCenter(gx, gz);
    write(x, z, dx, dz, levelMask[i] > 0 ? 0.82 : 0.58);
    routed[i] = 1;
    queue.push(i);
  };
  for (let i = 0; i < waterMask.length; i++) {
    if (waterMask[i] !== 2) continue;
    const gx = i % GRID_SIZE_LOCAL, gz = Math.floor(i / GRID_SIZE_LOCAL);
    for (const { dx, dz } of SIDE_DIRS) {
      const next = cellInfo(levelMask, waterMask, gx + dx, gz + dz);
      if (next.level < levelMask[i] || (next.water && next.level === levelMask[i]
        && waterMask[cellIndex(gx + dx, gz + dz)] === 1)) {
        route(gx, gz, dx, dz);
        break;
      }
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    for (const { dx, dz } of SIDE_DIRS) {
      const gx = i % GRID_SIZE_LOCAL + dx, gz = Math.floor(i / GRID_SIZE_LOCAL) + dz;
      if (!isInsideGrid(gx, gz)) continue;
      const j = cellIndex(gx, gz);
      if (waterMask[j] === 2 && !routed[j] && levelMask[j] === levelMask[i]) route(gx, gz, -dx, -dz);
    }
  }
  texture.needsUpdate = true;
}

/** Edge endpoints of a tile side, ordered so a quad built on them faces outward. */
function sideEdge(gx: number, gz: number, dx: number, dz: number): [number, number, number, number] {
  const x0 = gx - HALF_GRID, z0 = gz - HALF_GRID, x1 = x0 + 1, z1 = z0 + 1;
  if (dz === -1) return [x1, z0, x0, z0];
  if (dx === 1) return [x1, z1, x1, z0];
  if (dz === 1) return [x0, z1, x1, z1];
  return [x0, z0, x0, z1];
}

/**
 * Raised tiles as one mesh: flat meadow tops (or stream beds) plus craggy,
 * slightly battered walls wherever a neighbour sits lower. Rendered with the
 * terrain material, whose slope logic turns tops into moss and walls into rock.
 */
export function buildTerraceGeometry(levelMask: number[], waterMask: WaterCellType[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const wallHeight: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], low = 0, high = 0) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    wallHeight.push(low, low, high, low, high, high);
  };
  const bulge = (x: number, z: number, y: number) => 0.03 + 0.07 * fbm2D(x * 1.7 + y * 0.9, z * 1.7 - y * 0.6, 2, 911);
  const segs = 3;
  for (let gz = 0; gz < GRID_SIZE_LOCAL; gz++) {
    for (let gx = 0; gx < GRID_SIZE_LOCAL; gx++) {
      const self = cellInfo(levelMask, waterMask, gx, gz);
      if (self.level <= 0) continue;
      const x0 = gx - HALF_GRID, z0 = gz - HALF_GRID, x1 = x0 + 1, z1 = z0 + 1;
      const top = solidTopY(self);
      quad([x0, top, z1], [x1, top, z1], [x1, top, z0], [x0, top, z0]);

      for (const { dx, dz } of SIDE_DIRS) {
        const n = cellInfo(levelMask, waterMask, gx + dx, gz + dz);
        const nTop = n.level > 0 ? solidTopY(n) : n.water ? -0.45 : terraceTopY(0);
        if (nTop >= top - 1e-4) continue;
        const bottom = nTop - 0.35;
        const mid = (top + nTop) / 2;
        const [ax, az, bx, bz] = sideEdge(gx, gz, dx, dz);
        for (let i = 0; i < segs; i++) {
          const t0 = i / segs, t1 = (i + 1) / segs;
          const px0 = ax + (bx - ax) * t0, pz0 = az + (bz - az) * t0;
          const px1 = ax + (bx - ax) * t1, pz1 = az + (bz - az) * t1;
          // Bulge fades to zero at the tile corners so neighbouring walls stay closed.
          const o = (x: number, z: number, y: number, t: number) => {
            const b = bulge(x, z, y) * Math.sin(Math.PI * t);
            return [x + dx * b, y, z + dz * b];
          };
          const topA = [px0, top, pz0], topB = [px1, top, pz1];
          const midA = o(px0, pz0, mid, t0), midB = o(px1, pz1, mid, t1);
          const botA = o(px0, pz0, bottom, t0), botB = o(px1, pz1, bottom, t1);
          // One byte per vertex. Store the visible height above the neighbouring
          // tile, with 1 reserved for the buried foot and 255 for the upper lip.
          quad(midA, midB, topB, topA, 128, 255);
          quad(botA, botB, midB, midA, 1, 128);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aWallHeight', new THREE.Uint8BufferAttribute(wallHeight, 1, true));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Flat water surfaces of streams dug on raised terraces. */
export function buildRaisedWaterGeometry(levelMask: number[], waterMask: WaterCellType[]): THREE.BufferGeometry {
  const pos: number[] = [], interior: number[] = [], indices: number[] = [];
  // Half-tile spacing leaves a centre line even in a one-tile ditch. Fan from
  // the centre so no corner triangle can consist solely of bank vertices.
  const ring = [[-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1]];
  const isBank = (x: number, z: number, y: number) => solidTopY(cellInfo(levelMask, waterMask, x, z)) > y;
  for (let gz = 0; gz < GRID_SIZE_LOCAL; gz++) {
    for (let gx = 0; gx < GRID_SIZE_LOCAL; gx++) {
      const c = cellInfo(levelMask, waterMask, gx, gz);
      if (!c.water || c.level <= 0) continue;
      const y = waterSurfaceY(c.level) - 0.015;
      const centre = interior.length;
      const { x, z } = gridToWorldCenter(gx, gz);
      pos.push(x, y, z);
      interior.push(1);
      for (let i = 0; i < ring.length; i++) {
        const [dx, dz] = ring[i];
        // Check every neighbour touching a corner so both sides of a bend agree.
        const bank = isBank(gx + dx, gz + dz, y)
          || (dx !== 0 && dz !== 0 && (isBank(gx + dx, gz, y) || isBank(gx, gz + dz, y)));
        pos.push(x + dx * 0.5, y, z + dz * 0.5);
        interior.push(bank ? 0 : 1);
        indices.push(centre, centre + 1 + i, centre + 1 + (i + 1) % ring.length);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aInterior', new THREE.Float32BufferAttribute(interior, 1));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export interface TerraceFallGeometry {
  sheets: THREE.BufferGeometry;
  foam: THREE.BufferGeometry;
  spray: THREE.BufferGeometry;
  count: number;
}

/**
 * Wherever a raised stream meets a lower neighbour (meadow or water) it spills
 * over the edge: a falling sheet, a foam apron at the foot and rising spray.
 */
export function buildTerraceFalls(levelMask: number[], waterMask: WaterCellType[]): TerraceFallGeometry {
  const sheet: number[] = [], sheetUv: number[] = [];
  const foam: number[] = [], foamUv: number[] = [];
  const spray: number[] = [], sprayDir: number[] = [], spraySeed: number[] = [];
  let count = 0;
  for (let gz = 0; gz < GRID_SIZE_LOCAL; gz++) {
    for (let gx = 0; gx < GRID_SIZE_LOCAL; gx++) {
      const c = cellInfo(levelMask, waterMask, gx, gz);
      if (!c.water || c.level <= 0) continue;
      const yTop = waterSurfaceY(c.level);
      for (const { dx, dz } of SIDE_DIRS) {
        const n = cellInfo(levelMask, waterMask, gx + dx, gz + dz);
        const yBot = surfaceY(n);
        if (yBot > yTop - 0.05) continue;
        count++;
        const [ax, az, bx, bz] = sideEdge(gx, gz, dx, dz);
        const off = 0.04;
        const A = [ax + dx * off, az + dz * off], B = [bx + dx * off, bz + dz * off];
        // uv.x runs along the world edge so neighbouring sheets continue seamlessly
        const ua = dx ? az : ax, ub = dx ? bz : bx;
        const drop = yTop - yBot;
        sheet.push(A[0], yTop, A[1], B[0], yTop, B[1], B[0], yBot, B[1], A[0], yTop, A[1], B[0], yBot, B[1], A[0], yBot, A[1]);
        sheetUv.push(ua, drop, ub, drop, ub, 0, ua, drop, ub, 0, ua, 0);
        // Foam apron lying on the surface below
        const reach = 0.5, yf = yBot + 0.02;
        const C = [A[0] + dx * reach, A[1] + dz * reach], D = [B[0] + dx * reach, B[1] + dz * reach];
        foam.push(A[0], yf, A[1], C[0], yf, C[1], D[0], yf, D[1], A[0], yf, A[1], D[0], yf, D[1], B[0], yf, B[1]);
        foamUv.push(ua, 0, ua, 1, ub, 1, ua, 0, ub, 1, ub, 0);
        // Spray puffs rising from the foot
        for (let k = 0; k < 10; k++) {
          const t = (k + 0.5) / 10;
          spray.push(ax + (bx - ax) * t + dx * 0.12, yBot, az + (bz - az) * t + dz * 0.12);
          sprayDir.push(dx, Math.min(1.2, drop), dz);
          spraySeed.push(fbm2D(gx * 3.1 + k, gz * 2.7 - k, 1, 77) * 7.0 + k * 0.37);
        }
      }
    }
  }
  const mk = (p: number[], uv?: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    return g;
  };
  const sprayGeo = mk(spray);
  sprayGeo.setAttribute('aDir', new THREE.Float32BufferAttribute(sprayDir, 3));
  sprayGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(spraySeed, 1));
  return { sheets: mk(sheet, sheetUv), foam: mk(foam, foamUv), spray: sprayGeo, count };
}

/** Shared uniforms of the terrace falls; uViewportHeight is set on resize. */
export const fallFxUniforms = {
  uViewportHeight: { value: 800 }
};

const FALL_NOISE = /* glsl */ `
  float fh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float fn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(fh(i), fh(i + vec2(1, 0)), u.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), u.x), u.y); }
`;

export function createTerraceFallMaterials(time: { value: number }, glow: { value: number }): {
  sheet: THREE.ShaderMaterial; foam: THREE.ShaderMaterial; spray: THREE.ShaderMaterial;
} {
  const sheet = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uGlow: glow },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlow;
      varying vec2 vUv; // x: along the edge (world), y: height above the foot (world)
      ${FALL_NOISE}
      void main() {
        float y = vUv.y;
        float streak = fn(vec2(vUv.x * 9.0, y * 3.0 + uTime * 2.2)) * 0.6 + fn(vec2(vUv.x * 23.0, y * 7.0 + uTime * 3.4)) * 0.4;
        float foot = smoothstep(0.0, 0.18, y);   // dissolves into foam at the foot
        float alpha = (0.45 + 0.45 * smoothstep(0.3, 0.75, streak)) * mix(0.55, 1.0, foot);
        vec3 col = mix(vec3(0.78, 0.92, 1.0), vec3(1.0, 0.95, 1.0), streak);
        col = mix(col, vec3(0.75, 0.72, 1.0) * 1.1, uGlow * 0.35);
        gl_FragColor = vec4(col * (0.9 + 0.35 * streak), alpha * 0.92);
      }
    `
  });
  const foam = new THREE.ShaderMaterial({
    uniforms: { uTime: time },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() { vUv = uv; vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;    // y: 0 at the wall, 1 at the apron's outer edge
      varying vec3 vWorld;
      ${FALL_NOISE}
      void main() {
        float bubbles = fn(vWorld.xz * 9.0 + vec2(0.0, uTime * 0.6)) * 0.6 + fn(vWorld.xz * 21.0 - vec2(uTime * 0.4, 0.0)) * 0.4;
        float ring = 0.5 + 0.5 * sin(vUv.y * 18.0 - uTime * 3.0);
        float fade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.6);
        float a = smoothstep(0.35, 0.75, bubbles * 0.75 + ring * 0.35) * fade;
        gl_FragColor = vec4(vec3(1.0, 0.97, 1.0), a * 0.85);
      }
    `
  });
  const spray = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uGlow: glow, uViewportHeight: fallFxUniforms.uViewportHeight },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aDir;
      attribute float aSeed;
      uniform float uTime;
      uniform float uViewportHeight;
      varying float vLife;
      void main() {
        float t = fract(uTime * 0.32 + aSeed);
        vLife = t;
        vec3 p = position;
        p.xz += aDir.xz * t * 0.38 + vec2(sin(aSeed * 13.0 + t * 4.0), cos(aSeed * 7.0 + t * 3.0)) * 0.06 * t;
        p.y += t * (0.25 + 0.35 * aDir.y);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        // World-sized puffs under the orthographic camera
        float worldSize = 0.14 + 0.28 * t;
        gl_PointSize = worldSize * projectionMatrix[1][1] * uViewportHeight * 0.5;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uGlow;
      varying float vLife;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        if (r > 0.5) discard;
        float soft = smoothstep(0.5, 0.0, r);
        float a = soft * (1.0 - vLife) * smoothstep(0.0, 0.12, vLife) * 0.42;
        vec3 col = mix(vec3(1.0, 0.98, 1.0), vec3(0.82, 0.78, 1.0), uGlow);
        gl_FragColor = vec4(col, a);
      }
    `
  });
  return { sheet, foam, spray };
}

/** Ground height including terraces and raised streams: what props, fog and the cursor stand on. */
export function groundHeightAt(
  terrainGeometry: THREE.BufferGeometry,
  levelMask: number[],
  waterMask: WaterCellType[],
  x: number,
  z: number
): number {
  const gx = Math.floor(x + HALF_GRID), gz = Math.floor(z + HALF_GRID);
  if (isInsideGrid(gx, gz) && levelMask[cellIndex(gx, gz)] > 0) {
    const c = cellInfo(levelMask, waterMask, gx, gz);
    return surfaceY(c);
  }
  return terrainHeightAt(terrainGeometry, x, z);
}

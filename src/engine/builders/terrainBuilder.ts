import * as THREE from 'three';
import {
  GRID_SIZE,
  HALF_GRID,
  PlacedBuilding,
  WaterCellType,
  cellIndex,
  getNileCourse,
  getNileHalfWidth,
  gridToWorldCenter,
  isInsideGrid
} from '../../state/worldState';
import { getBuildingDefinition, getEffectiveFootprint } from '../buildingRegistry';
import { applyWorldProportionalUVs, getPixelTexture } from '../textures/pixelTextureFactory';
import { fbm2D } from '../../utils/prng';

export const TERRAIN_SPAN = 96; // World [-48, +48]
export const TERRAIN_SEGMENTS = 192; // 0.5 world unit per vertex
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

function blurSeparable192(src: Float32Array, tmp: Float32Array, dst: Float32Array): void {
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
  buildings: PlacedBuilding[]
): void {
  const N = MOISTURE_TEX_SIZE;
  const rawWater = new Float32Array(N * N);
  const waterTypeGrid = new Uint8Array(N * N); // 0=dry, 1=Nile, 2=canal
  const shoreDistance = new Float32Array(N * N);
  const moistureField = new Float32Array(N * N);
  const smoothWater = new Float32Array(N * N);
  const tmpBuf = new Float32Array(N * N);

  const centerAtZ = getNileCourse(waterMask);

  // 1. Sample water mask on 192x192 grid (0.5 world unit resolution)
  for (let tz = 0; tz < N; tz++) {
    const worldZ = ((tz + 0.5) / N - 0.5) * TERRAIN_SPAN;
    const nileCenter = centerAtZ(worldZ);
    const nileHW = getNileHalfWidth(worldZ);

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
      } else {
        // Outer desert continuation of the natural Nile river
        if (Math.abs(worldX - nileCenter) <= nileHW) {
          rawWater[idx] = 1.0;
          waterTypeGrid[idx] = 1;
        }
      }
    }
  }

  // 2. Smooth water field (one separable pass preserves one-tile canals) for sloped river/canal banks & shoreline foam
  blurSeparable192(rawWater, tmpBuf, smoothWater);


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

  // 3. Radial moisture scatter on coarse 96x96 grid (radius = 3.8 tiles), then upsample & smooth
  const C = 96;
  const coarseMoisture = new Float32Array(C * C);


  for (let cz = 0; cz < C; cz++) {
    const worldZ = cz - C * 0.5 + 0.5;
    const nileCenter = centerAtZ(worldZ);
    const nileHW = getNileHalfWidth(worldZ);

    for (let cx = 0; cx < C; cx++) {
      const worldX = cx - C * 0.5 + 0.5;
      const gx = Math.floor(worldX + HALF_GRID);
      const gz = Math.floor(worldZ + HALF_GRID);

      let isWater = false;
      if (isInsideGrid(gx, gz)) {
        isWater = waterMask[cellIndex(gx, gz)] > 0;
      } else {
        isWater = Math.abs(worldX - nileCenter) <= nileHW;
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

  // Upsample coarse 96x96 moisture onto 192x192 with bilinear interpolation + smooth pass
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

  blurSeparable192(moistureField, tmpBuf, moistureField);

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
  if (!relief) {
    relief = new Float32Array(vertCount);
    for (let i = 0; i < vertCount; i++) relief[i] = desertRelief(posAttr.getX(i), posAttr.getZ(i));
    terrainGeometry.userData.dryRelief = relief;
  }

  // Each mesh vertex sits at the corner of four moisture texels.
  const stride = TERRAIN_SEGMENTS + 1;
  for (let i = 0; i < vertCount; i++) {
    const x = i % stride, z = Math.floor(i / stride);
    const x0 = Math.max(0, x - 1), x1 = Math.min(N - 1, x);
    const row0 = Math.max(0, z - 1) * N, row1 = Math.min(N - 1, z) * N;
    const sw = (smoothWater[row0 + x0] + smoothWater[row0 + x1]
      + smoothWater[row1 + x0] + smoothWater[row1 + x1]) * 0.25;
    const isNile = waterTypeGrid[row0 + x0] === 1;
    const dry = 1 - THREE.MathUtils.smoothstep(moistureField[row1 + x1], 0.02, 0.38);
    let y = DRY_LAND_HEIGHT + dry * relief[i];

    // Carve Nile riverbed & irrigation canals smoothly below water plane (y = 0)
    if (sw > 0.01) {
      // Half coverage is the common land/water contour, also used by the foam shader.
      const lip = THREE.MathUtils.smoothstep(sw, 0.10, 0.50);
      const bed = THREE.MathUtils.smoothstep(sw, 0.50, isNile ? 0.98 : 0.61);
      y = y * (1 - lip) - (isNile ? 0.56 : 0.43) * bed;
    }

    posAttr.setY(i, y);
  }

  // Foundations are graded independently of the river/moisture rebuild.
  let natural = terrainGeometry.userData.naturalHeight as Float32Array | undefined;
  if (!natural) terrainGeometry.userData.naturalHeight = natural = new Float32Array(vertCount);
  for (let i = 0; i < vertCount; i++) natural[i] = posAttr.getY(i);
  gradeBuildingPads(terrainGeometry, buildings);
}

function desertRelief(wx: number, wz: number): number {
  // Windward slopes are long and smooth; the lee face falls away quickly.
  const edge = Math.max(Math.abs(wx), Math.abs(wz)) - HALF_GRID;
  const fringe = THREE.MathUtils.smoothstep(edge, 0, 7);
  const sweep = wx * 0.38 + wz * 0.17 + 1.65 * Math.sin(wz * 0.19) + Math.sin(wx * 0.11);
  const ridge = Math.pow(0.5 + 0.5 * Math.sin(sweep), 2.8);
  let relief = ridge * (0.13 + fringe * 1.85);

  // Eroded sandstone benches beyond the northern build limit, cut by the river valley.
  if (wz < -HALF_GRID) {
    const fracture = fbm2D(wx * 0.29, wz * 0.31, 2, 901);
    const rim = -wz - HALF_GRID - 1.2 - 1.2 * Math.sin(wx * 0.23) + fracture;
    const extent = 1 - THREE.MathUtils.smoothstep(Math.abs(wx - 5), 14, 23);
    const shelves = THREE.MathUtils.smoothstep(rim, 0, 0.65)
      + 1.18 * THREE.MathUtils.smoothstep(rim, 1.45, 2.05)
      + 0.94 * THREE.MathUtils.smoothstep(rim, 4.2, 4.8);
    relief += extent * shelves;
  }

  return relief;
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
    if (!def) continue;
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

// Fractured ledges on the escarpment share one geometry with alternating bedding planes.
export function buildSandstoneLedge(): THREE.BufferGeometry {
  const rim = [[-1.0, -0.30], [-0.73, -0.67], [0.54, -0.61], [1.0, -0.26],
    [0.92, 0.34], [0.46, 0.60], [-0.64, 0.57], [-0.96, 0.29]];
  const vertices: number[] = [], colors: number[] = [];
  const courses = [[-0.42, 1.03], [0.17, 1.02], [0.23, 0.91], [0.31, 0.98], [0.76, 0.91], [0.84, 0.82]];
  const tones = [0xaa7b52, 0x926547, 0xae8054, 0xc09365, 0xdbb585, 0xe7c799];
  const corner = (i: number, layer: number) => {
    const [y, radius] = courses[layer];
    return [rim[i][0] * radius, y + 0.065 * Math.sin(i * 2.3), rim[i][1] * radius];
  };
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    for (let layer = 0; layer < courses.length; layer++) {
      const color = new THREE.Color(tones[layer]).lerp(new THREE.Color(0xffffff), 0.53).multiplyScalar(0.94 + 0.06 * Math.sin(i * 4.1));
      const a = corner(i, layer), b = corner(j, layer);
      const top = layer === courses.length - 1;
      const face = top ? [a, [0, 0.86, 0], b] :
        [a, corner(i, layer + 1), b, b, corner(i, layer + 1), corner(j, layer + 1)];
      for (const point of face) {
        vertices.push(...point);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return applyWorldProportionalUVs(geo, 0.95);
}

export function createCliffMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map: getPixelTexture('desertCliffRock'),
    vertexColors: true, flatShading: true, roughness: 1 });
  // Project after the instance transform so large and small ledges have the same texel density.
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_INSTANCING
        mat4 pose = modelMatrix * instanceMatrix;
        vec3 p = (pose * vec4(position, 1.0)).xyz;
        vec3 n = abs(transpose(inverse(mat3(pose))) * normal);
        vMapUv = (n.y >= max(n.x, n.z) ? p.xz : (n.x > n.z ? p.zy : p.xy)) * 0.95;
      #endif`);
  };
  return mat;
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

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMaterial);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  terrainMesh.name = 'DesertOasisTerrain';

  const waterGeo = new THREE.PlaneGeometry(TERRAIN_SPAN, TERRAIN_SPAN, 96, 96);
  waterGeo.rotateX(-Math.PI / 2);

  const waterMesh = new THREE.Mesh(waterGeo, waterMaterial);
  waterMesh.position.y = 0.0;
  waterMesh.renderOrder = 1;
  waterMesh.name = 'NileWaterSurface';

  return { terrainMesh, waterMesh };
}

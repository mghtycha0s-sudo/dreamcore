import * as THREE from 'three';
import {
  GRID_SIZE,
  HALF_GRID,
  PlacedBuilding,
  WaterCellType,
  cellIndex,
  getNileCenterWorldX,
  getNileHalfWidth,
  gridToWorldCenter,
  isInsideGrid
} from '../../state/worldState';
import { getBuildingDefinition, getEffectiveFootprint } from '../buildingRegistry';
import { fbm2D } from '../../utils/prng';

export const TERRAIN_SPAN = 96; // World [-48, +48]
export const TERRAIN_SEGMENTS = 192; // 0.5 world unit per vertex
export const MOISTURE_TEX_SIZE = 192; // 0.5 world unit per texel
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
  const playableMask = new Float32Array(N * N);
  const moistureField = new Float32Array(N * N);
  const smoothWater = new Float32Array(N * N);
  const tmpBuf = new Float32Array(N * N);

  // 1. Sample water mask on 192x192 grid (0.5 world unit resolution)
  for (let tz = 0; tz < N; tz++) {
    const worldZ = ((tz + 0.5) / N - 0.5) * TERRAIN_SPAN;
    const nileCenter = getNileCenterWorldX(worldZ);
    const nileHW = getNileHalfWidth(worldZ);

    for (let tx = 0; tx < N; tx++) {
      const worldX = ((tx + 0.5) / N - 0.5) * TERRAIN_SPAN;
      const idx = tz * N + tx;

      const gx = Math.floor(worldX + HALF_GRID);
      const gz = Math.floor(worldZ + HALF_GRID);

      if (isInsideGrid(gx, gz)) {
        playableMask[idx] = 1.0;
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

  // 2. Smooth water field (2 passes) for sloped river/canal banks & shoreline foam
  blurSeparable192(rawWater, tmpBuf, smoothWater);
  blurSeparable192(smoothWater, tmpBuf, smoothWater);

  // 3. Radial moisture scatter on coarse 96x96 grid (radius = 3.8 tiles), then upsample & smooth
  const C = 96;
  const coarseMoisture = new Float32Array(C * C);
  const radiusTiles = 3.85;
  const rCeil = Math.ceil(radiusTiles);

  for (let cz = 0; cz < C; cz++) {
    const worldZ = cz - C * 0.5 + 0.5;
    const nileCenter = getNileCenterWorldX(worldZ);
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

      for (let dz = -rCeil; dz <= rCeil; dz++) {
        const nz = cz + dz;
        if (nz < 0 || nz >= C) continue;
        for (let dx = -rCeil; dx <= rCeil; dx++) {
          const nx = cx + dx;
          if (nx < 0 || nx >= C) continue;
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist <= radiusTiles) {
            const val = Math.pow(1.0 - dist / radiusTiles, 1.25);
            const nIdx = nz * C + nx;
            if (val > coarseMoisture[nIdx]) {
              coarseMoisture[nIdx] = val;
            }
          }
        }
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
    moistureBuffer[o + 2] = Math.round(playableMask[i] * 255);
    moistureBuffer[o + 3] = 255;
  }
  moistureTexture.needsUpdate = true;

  // 5. Update Terrain Vertex Heights
  const posAttr = terrainGeometry.attributes.position as THREE.BufferAttribute;
  const vertCount = posAttr.count;

  const sampleSmoothWater = (wx: number, wz: number): { sw: number; isNile: boolean } => {
    const u = Math.max(0, Math.min(0.999, wx / TERRAIN_SPAN + 0.5));
    const v = Math.max(0, Math.min(0.999, wz / TERRAIN_SPAN + 0.5));
    const fx = u * (N - 1);
    const fz = v * (N - 1);
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(N - 1, x0 + 1);
    const z1 = Math.min(N - 1, z0 + 1);
    const tx = fx - x0;
    const tz = fz - z0;

    const s00 = smoothWater[z0 * N + x0];
    const s10 = smoothWater[z0 * N + x1];
    const s01 = smoothWater[z1 * N + x0];
    const s11 = smoothWater[z1 * N + x1];
    const sw = (s00 * (1 - tx) + s10 * tx) * (1 - tz) + (s01 * (1 - tx) + s11 * tx) * tz;

    const isNile = waterTypeGrid[z0 * N + x0] === 1;
    return { sw, isNile };
  };

  for (let i = 0; i < vertCount; i++) {
    const wx = posAttr.getX(i);
    const wz = posAttr.getZ(i);

    const { sw, isNile } = sampleSmoothWater(wx, wz);

    // Gentle rolling desert dunes outside the 40x40 buildable grid
    const edgeDist = Math.max(Math.abs(wx) - HALF_GRID, Math.abs(wz) - HALF_GRID, 0);
    const duneRamp = Math.min(1, edgeDist / 14);
    const smoothDuneRamp = duneRamp * duneRamp * (3 - 2 * duneRamp);

    let y = DRY_LAND_HEIGHT;
    if (smoothDuneRamp > 0.001) {
      const duneNoise = fbm2D(wx * 0.075 + 11.3, wz * 0.075 - 7.4, 3, 901);
      const ridge = Math.sin(wx * 0.14 + wz * 0.08 + duneNoise * 2.5) * 0.5 + 0.5;
      const duneHeight = (duneNoise * 2.4 + ridge * 1.15) * smoothDuneRamp;
      // Suppress dunes inside the outer Nile valley so river banks stay natural
      const riverSuppression = 1.0 - Math.min(1, sw * 2.2);
      y += duneHeight * riverSuppression;
    } else {
      // Micro organic undulation on dry desert far from water (tiny so buildings never float)
      const micro = (fbm2D(wx * 0.22, wz * 0.22, 2, 333) - 0.5) * 0.025;
      y += micro * (1 - Math.min(1, sw * 3));
    }

    // Carve Nile riverbed & irrigation canals smoothly below water plane (y = 0)
    if (sw > 0.01) {
      const carveT = Math.min(1, sw / 0.75);
      const smoothCarve = carveT * carveT * (3 - 2 * carveT);
      const targetDepth = isNile ? -0.62 : -0.40;
      y = y * (1 - smoothCarve) + targetDepth * smoothCarve;
    }

    posAttr.setY(i, y);
  }

  posAttr.needsUpdate = true;
  terrainGeometry.computeVertexNormals();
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

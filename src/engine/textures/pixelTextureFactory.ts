import * as THREE from 'three';
import { createRng } from '../../utils/prng';

/**
 * Procedural surface textures for the dreamcore diorama. All textures are near-white
 * detail maps: the pastel tint comes from each material's `color`, so one stucco map
 * serves mint, mustard, peach and pink buildings alike.
 */
export type DreamTextureKey = 'pastelStucco' | 'dreamPaving' | 'mossRock';

const textureCache = new Map<DreamTextureKey, THREE.CanvasTexture>();

function configureTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx, img: ctx.createImageData(size, size) };
}

// Tileable value noise on a periodic lattice.
function periodicNoise(rng: () => number, cells: number) {
  const lattice = Array.from({ length: cells * cells }, () => rng());
  return (u: number, v: number) => {
    const x = u * cells, y = v * cells;
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const at = (i: number, j: number) => lattice[((j % cells + cells) % cells) * cells + ((i % cells + cells) % cells)];
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

/** Matte, finely grained plaster – smooth at distance, tactile up close. */
function generatePastelStucco(): THREE.CanvasTexture {
  const S = 128;
  const { canvas, ctx, img } = makeCanvas(S);
  const rng = createRng(90210);
  const broad = periodicNoise(rng, 4);
  const fine = periodicNoise(rng, 32);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const n = broad(u, v) * 0.55 + fine(u, v) * 0.45;
      const speck = rng() < 0.012 ? -10 : 0;
      const value = 236 + (n - 0.5) * 22 + (rng() - 0.5) * 6 + speck;
      const o = (y * S + x) * 4;
      img.data[o] = value + 2;
      img.data[o + 1] = value;
      img.data[o + 2] = value - 1;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas);
}

/** Large smooth slabs with soft hairline joints, tinted lilac-grey by the material. */
function generateDreamPaving(): THREE.CanvasTexture {
  const S = 128;
  const { canvas, ctx, img } = makeCanvas(S);
  const rng = createRng(31337);
  const fine = periodicNoise(rng, 24);
  const slabTone: number[] = Array.from({ length: 16 }, () => (rng() - 0.5) * 10);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const row = Math.floor(y / 32);
      const shifted = (x + (row % 2) * 32) % S;
      const col = Math.floor(shifted / 64);
      const jointY = Math.min(y % 32, 31 - (y % 32));
      const jointX = Math.min(shifted % 64, 63 - (shifted % 64));
      const joint = Math.min(jointX, jointY);
      const jointShade = joint < 1 ? -26 : joint < 2 ? -9 : 0;
      const value = 228 + slabTone[(row * 2 + col) % 16] + (fine(x / S, y / S) - 0.5) * 12 + jointShade;
      const o = (y * S + x) * 4;
      img.data[o] = value;
      img.data[o + 1] = value;
      img.data[o + 2] = value + 3;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas);
}

/** Dark weathered rock with mossy drips for crags and cliff ledges. */
function generateMossRock(): THREE.CanvasTexture {
  const S = 128;
  const { canvas, ctx, img } = makeCanvas(S);
  const rng = createRng(4242);
  const broad = periodicNoise(rng, 6);
  const fine = periodicNoise(rng, 28);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const strata = Math.sin((v + broad(u, v) * 0.12) * Math.PI * 10) * 0.5 + 0.5;
      const rock = 0.55 + (fine(u, v) - 0.5) * 0.35 + (strata - 0.5) * 0.12;
      const moss = Math.max(0, broad(u * 2 % 1, v) - 0.58) * 2.4;
      const o = (y * S + x) * 4;
      const g = rock * 255;
      img.data[o] = g * (1 - moss * 0.45);
      img.data[o + 1] = g * (1 - moss * 0.05);
      img.data[o + 2] = g * (1 - moss * 0.5) + 4;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas);
}

export function getDreamTexture(key: DreamTextureKey): THREE.CanvasTexture {
  const cached = textureCache.get(key);
  if (cached) return cached;
  const created = key === 'pastelStucco' ? generatePastelStucco()
    : key === 'dreamPaving' ? generateDreamPaving()
    : generateMossRock();
  textureCache.set(key, created);
  return created;
}

/**
 * Applies world-space proportional triplanar UVs to any BufferGeometry (converting indexed to
 * non-indexed) so texel density stays consistent across tiny houses and giant spires.
 */
export function applyWorldProportionalUVs(
  geometry: THREE.BufferGeometry,
  repeatsPerUnit = 1.0
): THREE.BufferGeometry {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  geo.computeVertexNormals();

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const uvs = new Float32Array(count * 2);

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);

    ab.subVectors(b, a);
    ac.subVectors(c, a);
    normal.crossVectors(ab, ac).normalize();

    const nx = Math.abs(normal.x);
    const ny = Math.abs(normal.y);
    const nz = Math.abs(normal.z);

    for (let k = 0; k < 3; k++) {
      const vx = pos.getX(i + k);
      const vy = pos.getY(i + k);
      const vz = pos.getZ(i + k);

      let u = 0;
      let v = 0;
      if (nx >= ny && nx >= nz) {
        u = vz * repeatsPerUnit;
        v = vy * repeatsPerUnit;
      } else if (nz >= nx && nz >= ny) {
        u = vx * repeatsPerUnit;
        v = vy * repeatsPerUnit;
      } else {
        u = vx * repeatsPerUnit;
        v = vz * repeatsPerUnit;
      }

      uvs[(i + k) * 2] = u;
      uvs[(i + k) * 2 + 1] = v;
    }
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

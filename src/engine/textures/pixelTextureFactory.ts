import * as THREE from 'three';
import { createRng } from '../../utils/prng';

export type PixelTextureKey =
  | 'desertCliffRock'
  | 'sandstonePaving'
  | 'sandstoneBlock'
  | 'turaLimestone'
  | 'mudbrickPlaster'
  | 'stripedFabric'
  | 'woodPlanks'
  | 'farmRows';

const textureCache = new Map<PixelTextureKey, THREE.CanvasTexture>();

function configureRetroTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(size: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function rgbCss(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r)}, ${clamp(g)}, ${clamp(b)})`;
}

/**
 * 1. sandstoneBlock (32x32):
 * Warm dusty ochre sandstone ashlar blocks with fine dark mortar joints & weathered speckles.
 */
function generateSandstoneBlock(): THREE.CanvasTexture {
  const S = 32;
  const { canvas, ctx } = makeCanvas(S);
  const rng = createRng(104729);

  // Base warm sandstone fill with subtle per-pixel grain
  const rowHeights = [8, 8, 8, 8];
  let yCursor = 0;

  for (let row = 0; row < rowHeights.length; row++) {
    const rh = rowHeights[row];
    const xOffset = (row % 2) * 8;
    const blockW = 16;

    for (let dy = 0; dy < rh; dy++) {
      const py = yCursor + dy;
      const isHorizMortar = dy === rh - 1;
      const isTopHighlight = dy === 0;

      for (let px = 0; px < S; px++) {
        const bx = (px + xOffset) % S;
        const blockIdx = Math.floor(((px + xOffset) % S) / blockW);
        const isVertMortar = bx % blockW === blockW - 1;

        // Slight per-block tint
        const blockTone = ((row * 7 + blockIdx * 13) % 5 - 2) * 3.5;
        const grain = (rng() - 0.5) * 11;

        let r = 216 + blockTone + grain;
        let g = 180 + blockTone * 0.85 + grain * 0.85;
        let b = 128 + blockTone * 0.7 + grain * 0.7;

        if (isHorizMortar || isVertMortar) {
          r -= 38;
          g -= 34;
          b -= 26;
        } else if (isTopHighlight) {
          r += 10;
          g += 8;
          b += 5;
        }

        // Occasional weathered sand pit pixel
        if (!isHorizMortar && !isVertMortar && rng() < 0.045) {
          r -= 20;
          g -= 18;
          b -= 14;
        }

        ctx.fillStyle = rgbCss(r, g, b);
        ctx.fillRect(px, py, 1, 1);
      }
    }
    yCursor += rh;
  }

  return configureRetroTexture(canvas);
}

/**
 * 2. turaLimestone (32x32):
 * Smooth, pale cream/ivory Tura limestone casing with delicate, subtle stone joints.
 */
function generateTuraLimestone(): THREE.CanvasTexture {
  const S = 32;
  const { canvas, ctx } = makeCanvas(S);
  const rng = createRng(209713);

  const rowH = 8;
  for (let py = 0; py < S; py++) {
    const row = Math.floor(py / rowH);
    const dy = py % rowH;
    const xOff = (row % 2) * 8;
    const isHJoint = dy === rowH - 1;

    for (let px = 0; px < S; px++) {
      const bx = (px + xOff) % 16;
      const blockId = Math.floor(((px + xOff) % S) / 16);
      const isVJoint = bx === 15;

      const blockShift = ((row * 5 + blockId * 11) % 3 - 1) * 2.5;
      const grain = (rng() - 0.5) * 6.5;

      let r = 239 + blockShift + grain;
      let g = 226 + blockShift * 0.9 + grain * 0.9;
      let b = 197 + blockShift * 0.8 + grain * 0.8;

      if (isHJoint || isVJoint) {
        r -= 19;
        g -= 18;
        b -= 16;
      } else if (dy === 0) {
        r += 5;
        g += 5;
        b += 4;
      }

      ctx.fillStyle = rgbCss(r, g, b);
      ctx.fillRect(px, py, 1, 1);
    }
  }

  return configureRetroTexture(canvas);
}

/**
 * 3. mudbrickPlaster (32x32):
 * Warm granular sun-dried mudbrick plaster with subtle peeking brick hints.
 */
function generateMudbrickPlaster(): THREE.CanvasTexture {
  const S = 32;
  const { canvas, ctx } = makeCanvas(S);
  const rng = createRng(314159);

  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const grain = (rng() - 0.5) * 14;
      const plasterPatch = Math.sin(px * 0.35 + py * 0.28) * 5;
      let r = 208 + plasterPatch + grain;
      let g = 167 + plasterPatch * 0.82 + grain * 0.82;
      let b = 116 + plasterPatch * 0.65 + grain * 0.65;

      // Subtle exposed mudbrick joint hints in small patches
      const brickRow = Math.floor(py / 4);
      const brickX = (px + (brickRow % 2) * 4) % 8;
      const showBrickHint =
        ((px > 4 && px < 13 && py > 18 && py < 28) ||
          (px > 19 && px < 28 && py > 5 && py < 14));

      if (showBrickHint && (py % 4 === 3 || brickX === 7)) {
        r -= 24;
        g -= 21;
        b -= 16;
      }

      ctx.fillStyle = rgbCss(r, g, b);
      ctx.fillRect(px, py, 1, 1);
    }
  }

  return configureRetroTexture(canvas);
}

/**
 * 4. stripedFabric (16x16):
 * Woven bazaar awning cloth with muted stripes in terracotta, warm ochre, and cream.
 */
function generateStripedFabric(): THREE.CanvasTexture {
  const S = 16;
  const { canvas, ctx } = makeCanvas(S);
  const rng = createRng(424242);

  // 4-pixel stripe bands: Cream, Terracotta, Cream, Warm Ochre
  const palette: Array<[number, number, number]> = [
    [234, 219, 189], // Cream linen
    [186, 84, 59],   // Muted terracotta
    [234, 219, 189], // Cream linen
    [209, 152, 66]   // Dusty saffron ochre
  ];

  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const band = Math.floor(px / 4) % 4;
      const [br, bg, bb] = palette[band];
      const weave = ((px + py) % 2 === 0 ? 5 : -5) + (rng() - 0.5) * 6;
      ctx.fillStyle = rgbCss(br + weave, bg + weave * 0.85, bb + weave * 0.7);
      ctx.fillRect(px, py, 1, 1);
    }
  }

  return configureRetroTexture(canvas);
}

/**
 * 5. woodPlanks (16x16):
 * Dark weathered cedar/acacia wood planks with dark seams and subtle grain.
 */
function generateWoodPlanks(): THREE.CanvasTexture {
  const S = 16;
  const { canvas, ctx } = makeCanvas(S);
  const rng = createRng(515151);

  for (let py = 0; py < S; py++) {
    const plankIdx = Math.floor(py / 4);
    const isSeam = py % 4 === 3;

    for (let px = 0; px < S; px++) {
      const isButtJoint = px === ((plankIdx * 7 + 3) % 16);
      const grain = (rng() - 0.5) * 12 + ((plankIdx % 2) * 7 - 3);

      let r = 128 + grain;
      let g = 88 + grain * 0.72;
      let b = 55 + grain * 0.52;

      if (isSeam || isButtJoint) {
        r -= 36;
        g -= 28;
        b -= 19;
      }

      ctx.fillStyle = rgbCss(r, g, b);
      ctx.fillRect(px, py, 1, 1);
    }
  }

  return configureRetroTexture(canvas);
}

/**
 * 6. farmRows (32x32):
 * Dark fertile Nile silt furrows with lush green vegetable rows & golden grain strips.
 */
function generateFarmRows(): THREE.CanvasTexture {
  const S = 32;
  const { canvas, ctx } = makeCanvas(S);
  const rng = createRng(616161);

  for (let py = 0; py < S; py++) {
    // 4-pixel furrow cycle along Y
    const furrowPhase = py % 4;
    const isSoilTrench = furrowPhase === 0;
    const isWheatHalf = py >= 16;

    for (let px = 0; px < S; px++) {
      const grain = (rng() - 0.5) * 16;
      let r: number;
      let g: number;
      let b: number;

      if (isSoilTrench || px === 0 || px === 31) {
        // Damp dark Nile loam trench
        r = 88 + grain * 0.6;
        g = 66 + grain * 0.5;
        b = 44 + grain * 0.4;
      } else if (isWheatHalf) {
        // Golden emmer wheat & barley rows
        const tuft = ((px + py) % 3 === 0 ? 12 : -4);
        r = 208 + tuft + grain;
        g = 171 + tuft * 0.8 + grain * 0.8;
        b = 76 + grain * 0.5;
      } else {
        // Leafy green oasis vegetables / herbs
        const leaf = ((px * 3 + py) % 4 === 0 ? 14 : -6);
        r = 92 + leaf * 0.6 + grain * 0.6;
        g = 142 + leaf + grain * 0.8;
        b = 58 + grain * 0.4;
      }

      ctx.fillStyle = rgbCss(r, g, b);
      ctx.fillRect(px, py, 1, 1);
    }
  }

  return configureRetroTexture(canvas);
}

// A repeating flagstone mosaic. Distances wrap on both axes so slabs continue
// across the edge of the texture as well as across the middle of a plaza.
function generateSandstonePaving(): THREE.CanvasTexture {
  const size = 32;
  const { canvas, ctx } = makeCanvas(size);
  const rng = createRng(70231);
  const slabs = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      slabs.push({
        x: ((col + 0.3 + (row % 2) * 0.5 + rng() * 0.32) * size / 3) % size,
        y: (row + 0.3 + rng() * 0.4) * size / 4,
        shade: rng() * 19 - 8
      });
    }
  }
  const owner = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let best = Infinity;
      slabs.forEach((slab, i) => {
        const dx = Math.abs(x - slab.x), dy = Math.abs(y - slab.y);
        const d = (Math.min(dx, size - dx) * 0.72) ** 2 + Math.min(dy, size - dy) ** 2;
        if (d < best) { best = d; owner[y * size + x] = i; }
      });
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const id = owner[y * size + x];
      const joint = id !== owner[y * size + (x + size - 1) % size] ||
        id !== owner[((y + size - 1) % size) * size + x];
      const shade = slabs[id].shade + rng() * 6 - 3;
      ctx.fillStyle = joint ? rgbCss(179 + shade, 155 + shade, 121 + shade)
        : rgbCss(223 + shade, 202 + shade, 165 + shade);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return configureRetroTexture(canvas);
}

function generateDesertCliffRock(): THREE.CanvasTexture {
  const size = 32;
  const { canvas, ctx } = makeCanvas(size);
  const rng = createRng(65837);
  for (let x = 0; x < size; x++) {
    const bend = Math.round(1.3 * Math.sin(x * Math.PI / 16) + 0.6 * Math.sin(x * Math.PI / 8));
    for (let y = 0; y < size; y++) {
      const row = (y + bend + size) % size;
      const seam = row === 5 || row === 17 || row === 27;
      const grain = (rng() - 0.5) * 13 + 8 * Math.sin((row + 2) * Math.PI / 8);
      const shade = grain + (seam ? -24 : 0);
      ctx.fillStyle = rgbCss(192 + shade, 149 + shade, 102 + shade);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = 'rgba(77, 51, 35, 0.48)';
  for (const [x, y, length] of [[5, 6, 6], [21, 17, 4], [28, 27, 3]]) {
    for (let i = 0; i < length; i++) ctx.fillRect(x + Math.floor(i / 2), y + i, 1, 1);
  }
  return configureRetroTexture(canvas);
}

export function getPixelTexture(key: PixelTextureKey): THREE.CanvasTexture {
  const cached = textureCache.get(key);
  if (cached) return cached;

  let created: THREE.CanvasTexture;
  switch (key) {
    case 'desertCliffRock':
      created = generateDesertCliffRock();
      break;
    case 'sandstonePaving':
      created = generateSandstonePaving();
      break;
    case 'sandstoneBlock':
      created = generateSandstoneBlock();
      break;
    case 'turaLimestone':
      created = generateTuraLimestone();
      break;
    case 'mudbrickPlaster':
      created = generateMudbrickPlaster();
      break;
    case 'stripedFabric':
      created = generateStripedFabric();
      break;
    case 'woodPlanks':
      created = generateWoodPlanks();
      break;
    case 'farmRows':
      created = generateFarmRows();
      break;
  }

  textureCache.set(key, created);
  return created;
}

/**
 * Applies world-space proportional triplanar UVs to any BufferGeometry (converting indexed to
 * non-indexed) so texel density stays 100% consistent across tiny mud houses and massive pyramids!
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
      // Dominant axis projection keeps horizontal stone/brick courses level on walls & pyramid slopes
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

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { markFilmEmitter } from '../shaders/filmGlow';

// Each chapel has a 1024 × 512 row in the same mipmapped texture.
const LEAD = '#392e50';
const GOLD = '#ffc875';
const PEARL = '#fff1cb';
const PETALS = ['#ea769d', '#79d9df', '#ac98f2', '#ffa68b'];

function drawOpalRow(c: CanvasRenderingContext2D): void {
  c.save();
  c.translate(256, 256);
  const ground = c.createRadialGradient(0, 0, 35, 0, 0, 255);
  ground.addColorStop(0, '#d3bcc0');
  ground.addColorStop(0.65, '#897e9d');
  ground.addColorStop(1, '#4d536e');
  c.fillStyle = ground;
  c.fillRect(-256, -256, 512, 512);

  // Pale pointed petals around a single warm centre. The two inner
  // brass circles are real geometry in front of this pane.
  const tints = ['#bbadc9', '#93acb6', '#d2aeb3'];
  c.lineWidth = 3;
  c.strokeStyle = '#51475f';
  for (let i = 0; i < 12; i++) {
    const pane = c.createLinearGradient(0, -40, 0, -226);
    pane.addColorStop(0, '#f6d5aa');
    pane.addColorStop(0.55, tints[i % 3]);
    pane.addColorStop(1, '#e3dce2');
    c.beginPath();
    c.moveTo(0, -30);
    c.bezierCurveTo(-17, -100, -61, -156, 0, -226);
    c.bezierCurveTo(61, -156, 17, -100, 0, -30);
    c.fillStyle = pane;
    c.fill();
    c.stroke();
    c.rotate(Math.PI / 6);
  }
  c.beginPath();
  c.arc(0, 0, 40, 0, Math.PI * 2);
  c.fillStyle = '#ffe1b4';
  c.fill();
  c.stroke();
  c.restore();

  // Frosted side lights and a round, softly lit pane facing the garden.
  const side = c.createLinearGradient(604, 0, 675, 512);
  side.addColorStop(0, '#787e97');
  side.addColorStop(0.35, '#a5b4c2');
  side.addColorStop(0.7, '#c7bac1');
  side.addColorStop(1, '#eed1b4');
  c.fillStyle = side;
  c.fillRect(512, 0, 256, 512);
  const back = c.createRadialGradient(875, 303, 4, 896, 256, 130);
  back.addColorStop(0, '#f5dac2');
  back.addColorStop(0.58, '#bcb6ca');
  back.addColorStop(1, '#7986a0');
  c.fillStyle = back;
  c.fillRect(768, 0, 256, 512);
}

function atlas(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const c = canvas.getContext('2d')!;
  c.lineJoin = 'round';
  c.fillStyle = LEAD;
  c.fillRect(0, 0, canvas.width, canvas.height);
  const pane = (color: string | CanvasGradient, width = 5, lead = LEAD) => {
    c.closePath();
    c.fillStyle = color;
    c.fill();
    c.lineWidth = width;
    c.strokeStyle = lead;
    c.stroke();
  };
  const disk = (x: number, y: number, r: number, color: string, width = 5, lead = LEAD) => {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    pane(color, width, lead);
  };
  const leaf = (x: number, y: number, w: number, h: number, color: string) => {
    const glow = c.createLinearGradient(x, y, x, y - h);
    glow.addColorStop(0, PEARL);
    glow.addColorStop(0.55, color);
    glow.addColorStop(1, '#7162bd');
    c.beginPath();
    c.moveTo(x, y);
    c.bezierCurveTo(x - w, y - h * 0.6, x - w * 0.52, y - h * 0.87, x, y - h);
    c.bezierCurveTo(x + w * 0.52, y - h * 0.87, x + w, y - h * 0.6, x, y);
    pane(glow);
  };

  c.save();
  c.translate(256, 256);
  disk(0, 0, 247, '#665098', 5, GOLD);
  for (let i = 0; i < 16; i++) {
    disk(0, -206, 39, i % 2 ? '#9a82ce' : '#6dbccc');
    leaf(0, -171, 27, 68, i % 2 ? '#f387af' : GOLD);
    c.rotate(Math.PI / 8);
  }
  disk(0, 0, 167, '#463873', 5, GOLD);
  for (let i = 0; i < 8; i++) {
    leaf(0, -18, 87, 148, PETALS[i % 4]);
    leaf(0, -29, 34, 96, i % 2 ? '#d982c4' : GOLD);
    c.rotate(Math.PI / 8);
    disk(0, -141, 13, PEARL, 4);
    c.rotate(Math.PI / 8);
  }
  disk(0, 0, 42, '#cd668e', 6, GOLD);
  disk(0, 0, 29, PEARL);
  c.restore();

  // Twin lancets, with a round light above their tips.
  c.save();
  c.translate(640, 0);
  c.fillStyle = '#65589e';
  c.fillRect(-120, 6, 240, 500);
  disk(0, 83, 56, '#77cdd5', 8);
  disk(0, 83, 32, GOLD);
  for (const sign of [-1, 1]) {
    const x = sign * 59;
    leaf(x, 554, 91, 414, sign < 0 ? '#e37dac' : '#80d8ea');
    leaf(x, 530, 55, 285, sign < 0 ? GOLD : '#e98fbe');
    disk(x, 356, 22, PEARL);
  }
  c.restore();

  // A continuous chain of lozenges along the crown of the barrel vault.
  c.save();
  c.translate(896, 0);
  c.fillStyle = '#7968ab';
  c.fillRect(-122, 0, 244, 512);
  for (let i = 0; i < 2; i++) {
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(114, 128);
    c.lineTo(0, 256);
    c.lineTo(-114, 128);
    pane(i ? '#e68eb2' : '#7ccada', 9);
    disk(0, 128, 62, '#97649c', 7);
    disk(0, 128, 39, PEARL, 6, GOLD);
    c.translate(0, 256);
  }
  c.restore();
  c.translate(0, 512);
  drawOpalRow(c);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

let glass: THREE.MeshStandardMaterial | undefined;

/** Reuse the sampled glass colour for the transmitted light. The dark
 * leading stays dark even when the chapel lights up at dusk. */
export function chapelGlass(panes: THREE.BufferGeometry[], glow: { value: number }, opal: boolean): THREE.Mesh {
  if (!glass) {
    glass = new THREE.MeshStandardMaterial({ map: atlas(), roughness: 0.31 });
    glass.onBeforeCompile = shader => {
      shader.uniforms.uGlow = glow;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;')
        .replace('#include <emissivemap_fragment>', `
          float transmissionScale = mix(0.6, 1.0, step(0.5, vMapUv.y));
          totalEmissiveRadiance = diffuseColor.rgb * transmissionScale * (0.15 + 0.59 * smoothstep(0.16, 0.85, uGlow));
          diffuseColor.rgb *= 0.54;`);
      markFilmEmitter(shader);
    };
    glass.customProgramCacheKey = () => 'chapel-stained-glass-v2';
  }
  // The standard plaster batcher would replace the hand-mapped UVs.
  const mesh = new THREE.Mesh(mergeGeometries(panes), glass);
  for (const pane of panes) pane.dispose();
  const uv = mesh.geometry.getAttribute('uv');
  // Canvas textures are flipped vertically. Stay half a texel inside the row.
  const bottom = opal ? 0 : 512;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (bottom + 0.5 + 511 * uv.getY(i)) / 1024);
  mesh.userData.batchStatic = true;
  mesh.receiveShadow = true;
  return mesh;
}

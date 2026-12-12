import * as THREE from 'three';
import { withMaterialShimmer } from '../shaders/materialShimmer';
import { StaticGeometryBatcher, dreamFxUniforms } from './buildingBuilders';
import { addGardenCypress, groveMaterials } from './natureBuilder';
import type { AdjacencyContext } from '../AdjacencyResolver';

/*
 * Okulus-Sanktuarium (4×4 landmark), after docs/reference_lodge_temple.webp:
 * a stepped peach-stone plinth with four stairs, a pyramid pierced by a round
 * oculus lined with turquoise-gold light, a glowing sphere floating in its
 * centre, a ring colonnade with arches and slim obelisks, and a still moat with
 * four small bridges. No figures, no religious or secret-society symbols.
 * Variants (seed % 3): turquoise-gold sphere; coral sphere floating a little
 * higher with companion orbs over the moat; pearl sphere in a turning gold ring.
 */

type Point = [number, number, number];

interface SanctuaryStyle {
  stone: number;
  sphere: number;
  sphereGlow: number;
  tunnelA: number;
  tunnelB: number;
  lift: number;
}

const STYLES: SanctuaryStyle[] = [
  { stone: 0xf3c2ae, sphere: 0xc6f7ef, sphereGlow: 0x5fe0cf, tunnelA: 0x66d9cf, tunnelB: 0xf2c879, lift: 0 },
  { stone: 0xf2b9b5, sphere: 0xffc8cb, sphereGlow: 0xff7f8f, tunnelA: 0x5fd3cc, tunnelB: 0xf4c27c, lift: 0.06 },
  { stone: 0xf1cfc2, sphere: 0xfffaf4, sphereGlow: 0xfff0dc, tunnelA: 0x74dcd6, tunnelB: 0xf0cf86, lift: 0 }
];
const GOLD = 0xe2bd74;
const PAVING = 0xf3e2d8;

const stoneCache = new Map<number, THREE.MeshStandardMaterial>();
const tunnelCache = new Map<number, THREE.ShaderMaterial>();
const sphereCache = new Map<number, THREE.MeshPhysicalMaterial>();
const glowCache = new Map<number, THREE.MeshStandardMaterial>();
let goldMat: THREE.MeshPhysicalMaterial | undefined;
let waterMat: THREE.MeshPhysicalMaterial | undefined;
let mistMat: THREE.MeshBasicMaterial | undefined;

/** Matte pastel stone. */
function stone(color: number): THREE.MeshStandardMaterial {
  let material = stoneCache.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness: 0.86 });
    stoneCache.set(color, material);
  }
  return material;
}

function shade(color: number, f: number): number {
  return new THREE.Color(color).multiplyScalar(f).getHex();
}

function gold(): THREE.MeshPhysicalMaterial {
  return goldMat ??= withMaterialShimmer(new THREE.MeshPhysicalMaterial({
    color: GOLD, metalness: 0.7, roughness: 0.28, clearcoat: 0.6
  }), 'metal');
}

/** Still moat water that mirrors the sky. */
function moatWater(): THREE.MeshPhysicalMaterial {
  return waterMat ??= new THREE.MeshPhysicalMaterial({
    color: 0x5fb9b8, roughness: 0.07, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05
  });
}

/** The oculus lining: unlit turquoise fading into gold at both mouths, with a slow swirl. */
function tunnelMaterial(style: SanctuaryStyle): THREE.ShaderMaterial {
  let material = tunnelCache.get(style.tunnelA);
  if (!material) {
    material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow,
        uA: { value: new THREE.Color(style.tunnelA) }, uB: { value: new THREE.Color(style.tunnelB) }
      },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uGlow;
        uniform vec3 uA;
        uniform vec3 uB;
        varying vec2 vUv;
        void main() {
          float mouth = abs(vUv.y - 0.5) * 2.0;
          vec3 col = mix(uA, uB, smoothstep(0.35, 1.0, mouth));
          float swirl = sin(vUv.x * 6.2832 * 3.0 + vUv.y * 9.0 - uTime * 0.8);
          col *= 0.82 + 0.12 * swirl;
          // Softly lit by day, a calm glow at night (kept near the bloom threshold)
          gl_FragColor = vec4(col * (0.78 + 0.3 * uGlow), 1.0);
        }
      `
    });
    tunnelCache.set(style.tunnelA, material);
  }
  return material;
}

function sphereMaterial(style: SanctuaryStyle, pearl: boolean): THREE.MeshPhysicalMaterial {
  let material = sphereCache.get(style.sphereGlow);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({
      color: style.sphere, emissive: style.sphereGlow, emissiveIntensity: pearl ? 1.1 : 1.6,
      roughness: 0.12, clearcoat: 1, ...(pearl ? { iridescence: 1, iridescenceIOR: 1.45 } : {})
    });
    material.userData.baseEmissive = material.emissiveIntensity;
    sphereCache.set(style.sphereGlow, material);
  }
  return material;
}

/** Small glowing orbs, gentler than the city's lamp orbs. */
function orbGlow(color: number): THREE.MeshStandardMaterial {
  let material = glowCache.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.5, roughness: 0.3 });
    glowCache.set(color, material);
  }
  return material;
}

function mist(): THREE.MeshBasicMaterial {
  if (mistMat) return mistMat;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return mistMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), color: 0xf6e8ff, transparent: true, opacity: 0.22, depthWrite: false
  });
}

function box(batch: StaticGeometryBatcher, material: THREE.Material, size: Point, pos: Point, rotY = 0): void {
  batch.add(material, new THREE.BoxGeometry(...size), { pos, rot: [0, rotY, 0] });
}

/** (x, z) turned by a quarter turns about the centre, matching a box turned by rotY = k·π/2. */
function turn(x: number, z: number, k: number): [number, number] {
  const a = k * Math.PI / 2;
  return [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
}

/** Flat ring band (part of a hollow cylinder) between two radii. */
function ringBand(inner: number, outer: number, h: number, phiStart = 0, phiLength = Math.PI * 2, segments = 64): THREE.LatheGeometry {
  return new THREE.LatheGeometry([
    new THREE.Vector2(inner, 0), new THREE.Vector2(outer, 0),
    new THREE.Vector2(outer, h), new THREE.Vector2(inner, h), new THREE.Vector2(inner, 0)
  ], segments, phiStart, phiLength);
}

/** Narrows an extrusion along z towards the apex: a triangular prism becomes a square pyramid. */
function taper(geometry: THREE.BufferGeometry, apex: number): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) * Math.max(0, 1 - pos.getY(i) / apex));
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Pyramid with a round tunnel through it, from native geometry: a trapezoid
 * with a circular hole, extruded and tapered; the capstone sits on top.
 */
function oculusPyramid(half: number, apex: number, cut: number, holeY: number, holeR: number) {
  const top = half * (1 - cut / apex);
  const shape = new THREE.Shape([
    new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(top, cut), new THREE.Vector2(-top, cut)
  ]);
  const hole = new THREE.Path();
  hole.absarc(0, holeY, holeR, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const body = new THREE.ExtrudeGeometry(shape, { depth: half * 2, bevelEnabled: false, curveSegments: 48 });
  body.translate(0, 0, -half);
  taper(body, apex);
  const lining = new THREE.CylinderGeometry(holeR * 0.996, holeR * 0.996, half * 2, 48, 1, true)
    .rotateX(Math.PI / 2).translate(0, holeY, 0);
  taper(lining, apex);
  return { body, lining, top };
}

export function buildOculusSanctuary(seed: number, _level = 1, _adjacency?: AdjacencyContext, soft = false): THREE.Group {
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const variant = seed % STYLES.length;
  const style = STYLES[variant];
  const peach = stone(style.stone), relief = stone(shade(style.stone, 0.86)), pale = stone(shade(style.stone, 1.06));
  const paving = stone(PAVING);
  const motions: ((t: number) => void)[] = [];

  // Round plaza inside the moat
  batch.add(paving, new THREE.CylinderGeometry(1.72, 1.72, 0.02, 72), { pos: [0, 0.01, 0] });

  // Stepped square plinth with relief panels
  const tiers = [[1.24, 0.1], [1.12, 0.1], [1.0, 0.1]] as const;
  let y = 0.02;
  tiers.forEach(([half, h], t) => {
    box(batch, peach, [half * 2, h, half * 2], [0, y + h / 2, 0]);
    box(batch, pale, [half * 2 + 0.01, 0.012, half * 2 + 0.01], [0, y + h - 0.006, 0]);
    if (t < 2) {
      for (let k = 0; k < 4; k++) {
        for (const along of [-0.62, 0.62]) {
          const [x, z] = turn(along * half, half + 0.004, k);
          box(batch, relief, [0.3, h * 0.42, 0.01], [x, y + h / 2, z], k * Math.PI / 2);
          // A small geometric inlay in each panel
          const [ix, iz] = turn(along * half, half + 0.01, k);
          box(batch, pale, [0.05, 0.05, 0.006], [ix, y + h / 2, iz], k * Math.PI / 2 + Math.PI / 4);
        }
      }
    }
    y += h;
  });
  const deckY = y;
  // Four stairs on the axes, with cheek walls; planters on the lowest tier's corners
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 6; i++) {
      const h = deckY - 0.02 - i * 0.05;
      const [x, z] = turn(0, 1.0 + 0.055 * i + 0.0275, k);
      box(batch, i % 2 ? peach : pale, [0.34, h, 0.055], [x, 0.02 + h / 2, z], k * Math.PI / 2);
    }
    for (const side of [-1, 1]) {
      const [x, z] = turn(side * 0.195, 1.13, k);
      box(batch, relief, [0.05, 0.2, 0.26], [x, 0.12, z], k * Math.PI / 2);
    }
    const [px, pz] = turn(1.18, 1.18, k);
    box(batch, relief, [0.13, 0.08, 0.13], [px, deckY - 0.16, pz]);
    batch.add(groveMaterials().foliage[k % groveMaterials().foliage.length], new THREE.IcosahedronGeometry(0.075, 0), {
      pos: [px, deckY - 0.08, pz]
    });
  }

  // The pyramid with its oculus, a raised frame round each mouth, and the capstone
  const half = 0.82, apex = 1.9, cut = 1.5, holeY = 0.64, holeR = 0.36;
  const pyramid = oculusPyramid(half, apex, cut, holeY, holeR);
  batch.add(peach, pyramid.body, { pos: [0, deckY, 0] });
  const tilt = Math.atan(half / apex);
  for (const back of [false, true]) {
    const frame = new THREE.TorusGeometry(holeR + 0.035, 0.028, 8, 56).scale(1, 1 / Math.cos(tilt), 1).rotateX(-tilt);
    if (back) frame.rotateY(Math.PI);
    const z = (half + 0.012) * (1 - holeY / apex) * (back ? -1 : 1);
    batch.add(pale, frame, { pos: [0, deckY + holeY, z] });
  }
  box(batch, gold(), [pyramid.top * 2 + 0.03, 0.022, pyramid.top * 2 + 0.03], [0, deckY + cut + 0.011, 0]);
  batch.add(pale, new THREE.ConeGeometry(pyramid.top * Math.SQRT2 * 1.03, apex - cut + 0.04, 4).rotateY(Math.PI / 4), {
    pos: [0, deckY + cut + 0.022 + (apex - cut + 0.04) / 2, 0]
  });

  // Ring colonnade: four arcs of arches, open on the axes, obelisks at each opening
  const colR = 1.5, gap = THREE.MathUtils.degToRad(14), colH = 0.36, base = 0.04;
  for (let k = 0; k < 4; k++) {
    const a0 = k * Math.PI / 2 + gap, span = Math.PI / 2 - gap * 2;
    batch.add(pale, ringBand(colR - 0.06, colR + 0.06, base, a0, span, 24), { pos: [0, 0.02, 0] });
    batch.add(peach, ringBand(colR - 0.045, colR + 0.045, 0.06, a0, span, 24), { pos: [0, 0.02 + base + colH + 0.12, 0] });
    batch.add(pale, ringBand(colR - 0.05, colR + 0.05, 0.014, a0, span, 24), { pos: [0, 0.02 + base + colH + 0.18, 0] });
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = a0 + span * i / (n - 1);
      const x = Math.sin(a) * colR, z = Math.cos(a) * colR;
      batch.add(pale, new THREE.CylinderGeometry(0.026, 0.031, colH, 10), { pos: [x, 0.02 + base + colH / 2, z] });
      if (i === n - 1) continue;
      const m = a + span / (n - 1) / 2;
      const r = colR * Math.sin(span / (n - 1) / 2);
      batch.add(peach, new THREE.TorusGeometry(r, 0.02, 6, 14, Math.PI), {
        pos: [Math.sin(m) * colR, 0.02 + base + colH, Math.cos(m) * colR], rot: [0, m, 0]
      });
    }
    for (const a of [k * Math.PI / 2 + gap * 0.55, k * Math.PI / 2 - gap * 0.55]) {
      const x = Math.sin(a) * (colR + 0.01), z = Math.cos(a) * (colR + 0.01);
      box(batch, relief, [0.13, 0.06, 0.13], [x, 0.05, z], a);
      batch.add(peach, new THREE.CylinderGeometry(0.034, 0.056, 0.5, 4), { pos: [x, 0.33, z], rot: [0, a + Math.PI / 4, 0] });
      batch.add(pale, new THREE.ConeGeometry(0.036, 0.07, 4), { pos: [x, 0.615, z], rot: [0, a + Math.PI / 4, 0] });
      box(batch, relief, [0.006, 0.22, 0.02], [x + Math.sin(a) * 0.045, 0.32, z + Math.cos(a) * 0.045], a + Math.PI / 2);
    }
  }

  // Moat with stone rims, four little bridges on the axes
  batch.add(pale, ringBand(1.71, 1.76, 0.05), { pos: [0, 0, 0] });
  batch.add(pale, ringBand(1.93, 1.98, 0.05), { pos: [0, 0, 0] });
  for (let k = 0; k < 4; k++) {
    const rot = k * Math.PI / 2;
    const [dx, dz] = turn(0, 1.845, k);
    box(batch, pale, [0.3, 0.035, 0.34], [dx, 0.075, dz], rot);
    for (const side of [-1, 1]) {
      const [px, pz] = turn(side * 0.14, 1.845, k);
      box(batch, peach, [0.025, 0.055, 0.34], [px, 0.12, pz], rot);
      batch.add(peach, new THREE.TorusGeometry(0.07, 0.016, 6, 12, Math.PI), { pos: [px, 0.02, pz], rot: [0, rot + Math.PI / 2, 0] });
    }
  }

  // Cypresses between colonnade and moat, and at the outer corners
  const foliage = groveMaterials().foliage;
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    addGardenCypress(group, batch, soft, 0.46, 0.075,
      [Math.sin(a) * 1.63, 0.02, Math.cos(a) * 1.63], (seed + k) % foliage.length);
    const [cx, cz] = turn(1.66, 1.66, k);
    box(batch, relief, [0.15, 0.07, 0.15], [cx, 0.035, cz]);
    addGardenCypress(group, batch, soft, 0.62, 0.09, [cx, 0.07, cz], (seed + k + 1) % foliage.length);
  }
  batch.flushInto(group);

  const water = new THREE.Mesh(new THREE.RingGeometry(1.76, 1.93, 96).rotateX(-Math.PI / 2), moatWater());
  water.position.y = 0.025;
  water.receiveShadow = true;
  group.add(water);
  const lining = new THREE.Mesh(pyramid.lining, tunnelMaterial(style));
  lining.position.y = deckY;
  lining.userData.noAO = true;
  group.add(lining);

  // The sphere in the oculus, breathing slowly
  const sphereY = deckY + holeY + style.lift;
  // The tunnel is long, and the game camera looks in at a slant: the sphere
  // floats in the front mouth of the oculus, where it can be seen
  const sphereZ = half * (1 - holeY / apex) * 0.62;
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.19, 32, 24), sphereMaterial(style, variant === 2));
  sphere.userData.noAO = true;
  group.add(sphere);
  const sphereMat = sphere.material as THREE.MeshPhysicalMaterial;
  motions.push(t => {
    const breath = Math.sin(t * 0.9);
    sphere.position.set(0, sphereY + breath * 0.025, sphereZ);
    sphere.scale.setScalar(1 + breath * 0.025);
    sphereMat.emissiveIntensity = sphereMat.userData.baseEmissive * (0.85 + 0.15 * (breath + 1) / 2);
  });
  if (variant === 2) {
    // A fine gold ring turning slowly inside the oculus
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.01, 8, 64), gold());
    ring.position.set(0, sphereY, sphereZ);
    group.add(ring);
    motions.push(t => { ring.rotation.set(t * 0.3, t * 0.45, 0); });
  }

  // Tiny orbs drifting over the moat; the coral variant adds larger companions
  const drifting = (count: number, radius: number, color: number, r: number, low: number) => {
    for (let i = 0; i < count; i++) {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), orbGlow(color));
      orb.userData.noAO = true;
      group.add(orb);
      const a0 = (i / count) * Math.PI * 2 + (seed % 7), phase = i * 1.7;
      motions.push(t => {
        const a = a0 + t * 0.05;
        orb.position.set(Math.sin(a) * radius, low + Math.sin(t * 0.8 + phase) * 0.05, Math.cos(a) * radius);
      });
    }
  };
  drifting(10, 1.85, variant === 1 ? 0xffd0a8 : 0xfff0c8, 0.02, 0.22);
  if (variant === 1) drifting(4, 1.85, 0xff8f9f, 0.05, 0.45);

  // Low mist drifting along the moat
  for (let i = 0; i < 6; i++) {
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.5).rotateX(-Math.PI / 2), mist());
    veil.userData.noAO = true;
    veil.renderOrder = 2;
    group.add(veil);
    const a0 = i * Math.PI / 3;
    motions.push(t => {
      const a = a0 + t * 0.02;
      veil.position.set(Math.sin(a) * 1.85, 0.07 + 0.02 * Math.sin(t * 0.3 + i), Math.cos(a) * 1.85);
      veil.rotation.y = a + Math.PI / 2;
    });
  }

  group.userData.animateRide = (t: number) => motions.forEach(m => m(t));
  group.userData.animateRide(0);
  group.userData.nightLightOffset = new THREE.Vector3(0, sphereY, sphereZ);
  group.userData.nightLightColor = style.sphereGlow;
  group.userData.nightLightPriority = 1.2;
  return group;
}

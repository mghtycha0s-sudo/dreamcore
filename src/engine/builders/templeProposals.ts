import * as THREE from 'three';
import { addSeat } from '../seats';
import { PASTEL, StaticGeometryBatcher, dreamFxUniforms, pastelMaterial } from './buildingBuilders';
import { box, cylinder, mysticGold, ribbedShaft, setMotion } from './surreal/mysticKit';

/*
 * Two simpler temple proposals (3×3) that borrow the Spire-Turm's language:
 * the same matte pastel stucco, the same stacked horizontal ribs, the same
 * square cream podium with slim corner pinnacles.
 *   A "Rippen-Pyramide": a pyramid of stacked square ribs, a small round
 *     portal glowing warm on its front, a sphere floating in front of it.
 *   B "Säulenrund": six ribbed columns on a round platform carry a flat ring;
 *     a sphere floats over a ribbed pedestal, stone benches in a circle.
 * Variants (seed % 3): pink, salmon, apricot stone, each with its own glow.
 */

type Point = [number, number, number];

// Third tint: a softer apricot than PASTEL.apricot, which reads too orange on the big ring
const STONES = [PASTEL.pink, PASTEL.salmon, 0xf4bc9a];
const GLOWS = [0xfff1dc, 0xffd6c2, 0xffe6a8];
const sphereCache = new Map<number, THREE.MeshStandardMaterial>();
let portalMat: THREE.MeshStandardMaterial | undefined;

function lighter(color: number, f = 0.35): number {
  return new THREE.Color(color).lerp(new THREE.Color(0xffffff), f).getHex();
}

function sphereMaterial(color: number): THREE.MeshStandardMaterial {
  let m = sphereCache.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: 0xfffaf2, emissive: color, emissiveIntensity: 1.1, roughness: 0.2 });
    sphereCache.set(color, m);
  }
  return m;
}

/** The warm glow inside a portal, like the Monolith-Bogen. */
function portalMaterial(): THREE.MeshStandardMaterial {
  return portalMat ??= new THREE.MeshStandardMaterial({
    color: 0xffc89a, emissive: 0xff9a5c, emissiveIntensity: 0.9, roughness: 0.5
  });
}

/** Square cream podium with a pale rib band and four slim corner pinnacles, like the spire's. */
function podium(batch: StaticGeometryBatcher, body: THREE.Material, rib: THREE.Material, half: number, h: number): void {
  const cream = pastelMaterial(PASTEL.cream);
  box(batch, cream, [half * 2, h, half * 2], [0, h / 2, 0]);
  box(batch, rib, [half * 2 + 0.04, 0.04, half * 2 + 0.04], [0, h + 0.02, 0]);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p: Point = [sx * (half - 0.1), 0, sz * (half - 0.1)];
      cylinder(batch, body, 0.045, 0.06, 0.6, [p[0], h + 0.34, p[2]], 6);
      batch.add(rib, new THREE.ConeGeometry(0.055, 0.24, 6), { pos: [p[0], h + 0.76, p[2]] });
    }
  }
}

/** A short stair down the front (+Z) of a podium of height h. */
function frontStair(batch: StaticGeometryBatcher, mat: THREE.Material, half: number, h: number, width: number): void {
  const steps = 3;
  for (let k = 0; k < steps; k++) {
    const sh = h * (steps - k) / steps;
    box(batch, mat, [width, sh, 0.12], [0, sh / 2, half + 0.06 + k * 0.12]);
  }
}

function breathing(sphere: THREE.Mesh, mat: THREE.MeshStandardMaterial, y: number, extra?: (t: number) => void) {
  return (t: number) => {
    sphere.position.y = y + Math.sin(t * 0.7) * 0.03;
    sphere.rotation.y = t * 0.3;
    mat.emissiveIntensity = (0.7 + 0.45 * dreamFxUniforms.uGlow.value) * (0.88 + 0.12 * Math.sin(t * 0.8));
    extra?.(t);
  };
}

export function buildRibPyramid(seed: number): THREE.Group {
  const root = new THREE.Group();
  const v = seed % 3;
  const body = pastelMaterial(STONES[v]), rib = pastelMaterial(lighter(STONES[v]));
  const gold = mysticGold();
  const half = 1.32, podiumH = 0.18;
  const batch = new StaticGeometryBatcher();
  podium(batch, body, rib, half, podiumH);
  frontStair(batch, pastelMaterial(PASTEL.cream), half - 0.36, podiumH, 0.7);

  // The pyramid: stacked square drums, each with a pale rib, shrinking to a point
  const y0 = podiumH + 0.04, height = 1.9, base = 0.92;
  const floors = Math.round(height / 0.085);
  const fh = height / floors;
  const radiusAt = (y: number) => Math.max(0.05, base * (1 - (y - y0) / height));
  for (let i = 0; i < floors - 1; i++) {
    const y = y0 + i * fh;
    const r = radiusAt(y);
    box(batch, body, [r * 2, fh * 0.76, r * 2], [0, y + fh * 0.38, 0]);
    box(batch, rib, [r * 2.12, fh * 0.24, r * 2.12], [0, y + fh * 0.88, 0]);
  }
  const topY = y0 + (floors - 1) * fh;
  batch.add(gold, new THREE.ConeGeometry(radiusAt(topY) * 1.5, 0.26, 4), {
    pos: [0, topY + 0.13, 0], rot: [0, Math.PI / 4, 0]
  });

  // A small round portal on the front face, tilted with the slope, glowing warm inside
  const slope = Math.atan(base / height);
  const portalY = y0 + 0.62, portalR = 0.24;
  const faceZ = radiusAt(portalY) * 1.06 + 0.015;
  batch.add(portalMaterial(), new THREE.CircleGeometry(portalR, 32), {
    pos: [0, portalY, faceZ], rot: [-slope, 0, 0]
  });
  batch.add(gold, new THREE.TorusGeometry(portalR + 0.02, 0.025, 8, 40), {
    pos: [0, portalY, faceZ + 0.005], rot: [-slope, 0, 0]
  });
  batch.add(rib, new THREE.TorusGeometry(portalR + 0.07, 0.03, 6, 40), {
    pos: [0, portalY, faceZ - 0.005], rot: [-slope, 0, 0], scale: [1, 1, 0.6]
  });
  batch.flushInto(root);

  // The sphere floats just in front of the portal
  const mat = sphereMaterial(GLOWS[v]);
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), mat);
  const sphereY = portalY;
  sphere.position.set(0, sphereY, faceZ + 0.2);
  sphere.castShadow = true;
  root.add(sphere);

  root.userData.nightLightOffset = new THREE.Vector3(0, sphereY, faceZ + 0.35);
  root.userData.nightLightColor = 0xffb27a;
  root.userData.nightLightPriority = 1.2;
  setMotion(root, breathing(sphere, mat, sphereY));
  return root;
}

export function buildPillarRotunda(seed: number): THREE.Group {
  const root = new THREE.Group();
  const v = seed % 3;
  const body = pastelMaterial(STONES[v]), rib = pastelMaterial(lighter(STONES[v]));
  const cream = pastelMaterial(PASTEL.cream);
  const gold = mysticGold();
  const half = 1.32, podiumH = 0.14;
  const batch = new StaticGeometryBatcher();
  podium(batch, body, rib, half, podiumH);
  for (const k of [0, 1, 2, 3]) {
    // A short stair on every side
    const a = k * Math.PI / 2;
    const steps = 2;
    for (let s = 0; s < steps; s++) {
      const sh = podiumH * (steps - s) / steps;
      const d = half + 0.06 + s * 0.12;
      batch.add(cream, new THREE.BoxGeometry(0.6, sh, 0.12), {
        pos: [Math.sin(a) * d, sh / 2, Math.cos(a) * d], rot: [0, a, 0]
      });
    }
  }

  // Round platform with a gold inlay ring
  const deckY = podiumH + 0.04 + 0.06;
  cylinder(batch, rib, 1.16, 1.18, 0.06, [0, deckY - 0.03, 0], 48);
  batch.add(gold, new THREE.TorusGeometry(1.08, 0.008, 4, 64), { pos: [0, deckY + 0.002, 0], rot: [-Math.PI / 2, 0, 0] });
  batch.add(gold, new THREE.TorusGeometry(0.4, 0.008, 4, 48), { pos: [0, deckY + 0.002, 0], rot: [-Math.PI / 2, 0, 0] });

  // Six ribbed columns carry a flat ring
  const colR = 0.98, colH = 0.95, count = 6;
  for (let i = 0; i < count; i++) {
    const a = (i + 0.5) * Math.PI * 2 / count;
    const x = Math.sin(a) * colR, z = Math.cos(a) * colR;
    cylinder(batch, cream, 0.1, 0.11, 0.05, [x, deckY + 0.025, z], 16);
    ribbedShaft(batch, body, rib, x, z, deckY + 0.05, colH, 0.065, 0.12, 16);
    cylinder(batch, cream, 0.1, 0.07, 0.05, [x, deckY + 0.05 + colH + 0.025, z], 16);
  }
  const ringY = deckY + 0.05 + colH + 0.05;
  const band = [[0.84, 0], [1.1, 0], [1.1, 0.1], [0.84, 0.1]].map(([r, y]) => new THREE.Vector2(r, y));
  batch.add(body, new THREE.LatheGeometry([...band, band[0]], 64), { pos: [0, ringY, 0] });
  batch.add(rib, new THREE.TorusGeometry(1.11, 0.025, 6, 64), { pos: [0, ringY + 0.1, 0], rot: [-Math.PI / 2, 0, 0], scale: [1, 1, 0.8] });
  batch.add(gold, new THREE.TorusGeometry(0.84, 0.012, 5, 64), { pos: [0, ringY + 0.05, 0], rot: [-Math.PI / 2, 0, 0] });

  // Ribbed pedestal in the middle
  cylinder(batch, cream, 0.16, 0.18, 0.04, [0, deckY + 0.02, 0], 4);
  const pedTop = ribbedShaft(batch, body, rib, 0, 0, deckY + 0.04, 0.28, 0.09, 0.2, 4);
  batch.add(gold, new THREE.CylinderGeometry(0.1, 0.08, 0.025, 4), { pos: [0, pedTop + 0.012, 0], rot: [0, Math.PI / 4, 0] });

  // Stone benches in a circle between the columns, facing the sphere
  const benchR = 0.66, benchH = 0.1;
  for (let i = 0; i < count; i++) {
    const a = i * Math.PI * 2 / count;
    const x = Math.sin(a) * benchR, z = Math.cos(a) * benchR;
    batch.add(cream, new THREE.BoxGeometry(0.34, 0.03, 0.12), { pos: [x, deckY + benchH - 0.015, z], rot: [0, a, 0] });
    for (const s of [-1, 1]) {
      const ox = Math.cos(a) * s * 0.12, oz = -Math.sin(a) * s * 0.12;
      batch.add(body, new THREE.BoxGeometry(0.05, benchH - 0.03, 0.09), {
        pos: [x + ox, deckY + (benchH - 0.03) / 2, z + oz], rot: [0, a, 0]
      });
    }
    for (const s of [-1, 1]) {
      const ox = Math.cos(a) * s * 0.07, oz = -Math.sin(a) * s * 0.07;
      addSeat(root, {
        object: root, local: new THREE.Vector3(x + ox, deckY + benchH, z + oz),
        face: new THREE.Vector3(-x, 0, -z).normalize(), pose: 'sit'
      });
    }
  }
  batch.flushInto(root);

  // The sphere over the pedestal, with a thin gold ring turning around it
  const mat = sphereMaterial(GLOWS[v]);
  const sphereY = pedTop + 0.3;
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 16), mat);
  sphere.position.y = sphereY;
  sphere.castShadow = true;
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.008, 5, 48), gold);
  halo.position.y = sphereY;
  root.add(sphere, halo);

  root.userData.nightLightOffset = new THREE.Vector3(0, sphereY, 0);
  root.userData.nightLightColor = 0xffc890;
  root.userData.nightLightPriority = 1.2;
  setMotion(root, breathing(sphere, mat, sphereY, t => {
    halo.position.y = sphere.position.y;
    halo.rotation.set(Math.PI / 2 + 0.4 * Math.sin(t * 0.25), t * 0.45, 0);
  }));
  return root;
}

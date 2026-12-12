import * as THREE from 'three';
import { withMaterialShimmer } from '../../shaders/materialShimmer';
import { StaticGeometryBatcher, dreamFxUniforms, pastelMaterial } from '../buildingBuilders';

/*
 * Shared parts for the mystical Surreal-Test rides: the city's matte pastel
 * stucco, horizontally ribbed shafts like the Spire-Turm, soft gold, glass orbs
 * and calm glowing lights (kept near the bloom threshold at night).
 */

export type Point = [number, number, number];
export const UP = new THREE.Vector3(0, 1, 0);

/**
 * Muted dusk palettes: stone, lighter rib, accent glow, glass tint, a pale
 * accent and a deeper tone for the main forms (rails, wheel rims, portal
 * rings), so they stand out against the pale paving.
 */
export const MYSTIC_STYLES = [
  { stone: 0xf0b9a6, rib: 0xf8d8c8, glow: 0xfff0d6, glass: 0xffd9e2, accent: 0xeab8c4, deep: 0xe4aab4 },
  { stone: 0xd9b3cf, rib: 0xeed6e8, glow: 0xe9d4ff, glass: 0xe2d6ff, accent: 0xcfbbe8, deep: 0xcbb6e6 },
  { stone: 0xeec3a4, rib: 0xf9e2cc, glow: 0xffe1a8, glass: 0xffe8c8, accent: 0xf2cfa6, deep: 0xedbf9e }
] as const;

/** Pearl lacquer for the solid lower shells of cabins and cars. */
export const PEARL = 0xfbf1e8;

/**
 * A rider's orb with body: the lower part is a solid pearl shell up to just
 * above the middle, glass only on top, so the cabin reads as a form from afar
 * and the rider still shows. Adds the shell to `batch`; returns the glass cap.
 */
export function pearlOrb(
  batch: StaticGeometryBatcher, glassColor: number, radius: number, y: number
): THREE.Mesh {
  const cut = Math.PI * 0.44; // from the top: glass above, pearl below
  batch.add(satin(PEARL), new THREE.SphereGeometry(radius, 20, 10, 0, Math.PI * 2, cut, Math.PI - cut), { pos: [0, y, 0] });
  batch.add(mysticGold(), new THREE.TorusGeometry(radius * Math.sin(cut) * 1.01, radius * 0.07, 6, 28), {
    pos: [0, y + radius * Math.cos(cut), 0], rot: [Math.PI / 2, 0, 0]
  });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.995, 20, 8, 0, Math.PI * 2, 0, cut), mysticGlass(glassColor));
  cap.position.y = y;
  cap.renderOrder = 2;
  return cap;
}
export type MysticStyle = (typeof MYSTIC_STYLES)[number];

export function stoneOf(color: number): THREE.Material {
  return pastelMaterial(color);
}

/** Original soft gold: read dark brown on the thicker spokes (little to reflect). */
export const ORIGINAL_MYSTIC_GOLD = { color: 0xe2bd74, metalness: 0.7, roughness: 0.3, clearcoat: 0.6 };
/** Paler, less metallic champagne gold that stays light from every side. */
export const MYSTIC_GOLD = { color: 0xf0d29a, metalness: 0.3, roughness: 0.34, clearcoat: 0.6 };

let goldMat: THREE.MeshPhysicalMaterial | undefined;
export function mysticGold(): THREE.MeshPhysicalMaterial {
  return goldMat ??= withMaterialShimmer(new THREE.MeshPhysicalMaterial(MYSTIC_GOLD), 'metal');
}

const glassCache = new Map<number, THREE.MeshPhysicalMaterial>();
/** Clear tinted glass for orbs riders sit in: they stay visible through it. */
export function mysticGlass(color: number): THREE.MeshPhysicalMaterial {
  let m = glassCache.get(color);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({
      color, emissive: color, emissiveIntensity: 0.18, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.05,
      transparent: true, opacity: 0.45,
      depthWrite: false, side: THREE.DoubleSide, iridescence: 0.6, iridescenceIOR: 1.4
    });
    glassCache.set(color, m);
  }
  return m;
}

/** Lights of the whole family: the Portalbahn's calm glow (see calmGlow). */
export function mysticGlow(color: number): THREE.MeshStandardMaterial {
  return calmGlow(color);
}

// --- From the Portalbahn (surrealCoaster.ts), the style the others follow ---
const lacquerCache = new Map<number, THREE.MeshPhysicalMaterial>();
const glowCache = new Map<number, THREE.MeshStandardMaterial>();
const veilCache = new Map<number, THREE.ShaderMaterial>();

/** Satin lacquer for the rail: muted, a soft sheen rather than a mirror. */
export function satin(color: number): THREE.MeshPhysicalMaterial {
  let material = lacquerCache.get(color);
  if (!material) {
    material = withMaterialShimmer(new THREE.MeshPhysicalMaterial({
      color, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3, sheen: 0.5, sheenColor: new THREE.Color(0xfff0e6)
    }), 'ceramic');
    lacquerCache.set(color, material);
  }
  return material;
}

/**
 * Calm light: a faint shine by day that deepens towards night via `uGlow`,
 * with a slow wave running through the portals (phase from the local
 * position, so all coasters share one program and the building batches can
 * merge them). Stays just under the night bloom threshold.
 */
export function calmGlow(color: number): THREE.MeshStandardMaterial {
  let material = glowCache.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.92, roughness: 0.35 });
    material.onBeforeCompile = shader => {
      shader.uniforms.uGlow = dreamFxUniforms.uGlow;
      shader.uniforms.uTime = dreamFxUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPortalPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPortalPos = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;\nuniform float uTime;\nvarying vec3 vPortalPos;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float portalWave = 0.85 + 0.15 * sin(uTime * 1.1 - dot(vPortalPos.xz, vec2(1.7, 1.1)));
          totalEmissiveRadiance *= (0.2 + smoothstep(0.12, 0.6, uGlow) * 0.72) * portalWave;`);
    };
    material.customProgramCacheKey = () => 'dreamcore-portal-glow-v1';
    glowCache.set(color, material);
  }
  return material;
}

/** The shimmering veil inside a portal: additive, faint by day, a little stronger at night. */
export function veilMaterial(color: number): THREE.ShaderMaterial {
  let material = veilCache.get(color);
  if (!material) {
    material = new THREE.ShaderMaterial({
      uniforms: { uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow, uColor: { value: new THREE.Color(color) } },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vPos;
        void main() {
          vUv = uv;
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime;
        uniform float uGlow;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vPos;
        void main() {
          vec2 p = vUv - 0.5;
          float r = length(p) * 2.0;
          float a = atan(p.y, p.x);
          float seedPhase = dot(vPos.xz, vec2(3.1, 2.3));
          float swirl = 0.6 + 0.4 * sin(a * 3.0 + r * 7.0 - uTime * 1.2 + seedPhase);
          float edge = smoothstep(1.0, 0.72, r) * (0.35 + 0.65 * smoothstep(0.0, 0.8, r));
          float strength = (0.07 + 0.11 * smoothstep(0.12, 0.6, uGlow)) * edge * swirl;
          gl_FragColor = vec4(uColor * strength, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    veilCache.set(color, material);
  }
  return material;
}

export function cylinder(
  batch: StaticGeometryBatcher, mat: THREE.Material, top: number, bottom: number, h: number, pos: Point, sides = 24
): void {
  batch.add(mat, new THREE.CylinderGeometry(top, bottom, h, sides), { pos });
}

export function box(batch: StaticGeometryBatcher, mat: THREE.Material, size: Point, pos: Point, rotY = 0): void {
  batch.add(mat, new THREE.BoxGeometry(...size), { pos, rot: [0, rotY, 0] });
}

export function beam(
  batch: StaticGeometryBatcher, mat: THREE.Material, from: THREE.Vector3, to: THREE.Vector3, radius: number, sides = 6
): void {
  const delta = to.clone().sub(from);
  const rot = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize()));
  batch.add(mat, new THREE.CylinderGeometry(radius, radius, delta.length(), sides), {
    pos: from.clone().lerp(to, 0.5).toArray(), rot: [rot.x, rot.y, rot.z]
  });
}

/**
 * A tapering shaft of stacked drums with a pale rib on each, the Spire-Turm's
 * signature. `sides` 4 gives square ribs. Returns the top height.
 */
export function ribbedShaft(
  batch: StaticGeometryBatcher, body: THREE.Material, rib: THREE.Material,
  x: number, z: number, y0: number, height: number, radius: number, taper: number, sides = 16
): number {
  const floors = Math.max(4, Math.round(height / 0.09));
  const fh = height / floors;
  const rotY = sides === 4 ? Math.PI / 4 : 0;
  for (let i = 0; i < floors; i++) {
    const r = radius * (1 - taper * (i / floors));
    const y = y0 + i * fh;
    batch.add(body, new THREE.CylinderGeometry(r, r, fh * 0.76, sides), { pos: [x, y + fh * 0.38, z], rot: [0, rotY, 0] });
    batch.add(rib, new THREE.CylinderGeometry(r * 1.14, r * 1.14, fh * 0.24, sides), { pos: [x, y + fh * 0.88, z], rot: [0, rotY, 0] });
  }
  return y0 + height;
}

/** A slim ribbed obelisk with a gold cap and a soft light on top. */
export function ribbedObelisk(
  batch: StaticGeometryBatcher, style: MysticStyle, x: number, z: number, y0: number, height: number, radius: number
): void {
  const top = ribbedShaft(batch, stoneOf(style.stone), stoneOf(style.rib), x, z, y0, height, radius, 0.35, 4);
  batch.add(mysticGold(), new THREE.ConeGeometry(radius * 0.9, radius * 2.6, 4), {
    pos: [x, top + radius * 1.3, z], rot: [0, Math.PI / 4, 0]
  });
  batch.add(mysticGlow(style.glow), new THREE.SphereGeometry(radius * 0.55, 10, 8), { pos: [x, top + radius * 3.1, z] });
}

export function setMotion(group: THREE.Group, update: (elapsed: number) => void): void {
  group.userData.animateRide = update;
}

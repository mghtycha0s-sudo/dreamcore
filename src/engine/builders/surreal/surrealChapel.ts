import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { StaticGeometryBatcher, dreamFxUniforms, pastelMaterial, spillMaterial } from '../buildingBuilders';

/*
 * Surreal-Test redesign of the Traumkapelle (`dream_chapel`, 2×3): an echo
 * monolith. A tall, windowless pastel monolith with fine vertical ribs stands
 * on a stepped plinth; its south face holds a tall round-arched portal that
 * glows warm orange from within. Two lower slabs on each side repeat it like
 * an echo, and a thin ring with a small orb hovers over the top. The entrance
 * stays on the south side (+z), like the chapel's door. No figures, no
 * religious symbols, no seats.
 * Variants (seed % 3): rosé pink, peach, coral rose.
 */

type Point = [number, number, number];

interface MonolithStyle {
  stone: number;
  core: [number, number, number];
  edge: [number, number, number];
  orb: number;
}

const STYLES: MonolithStyle[] = [
  { stone: 0xf2b4c6, core: [1.0, 0.62, 0.3], edge: [0.9, 0.3, 0.2], orb: 0xffa56a },
  { stone: 0xf7c8a9, core: [1.0, 0.7, 0.32], edge: [0.92, 0.4, 0.2], orb: 0xffbe72 },
  { stone: 0xf0aaa8, core: [1.0, 0.56, 0.34], edge: [0.85, 0.24, 0.24], orb: 0xff9a7a }
];

const PORTAL_HALF = 0.18;
const PORTAL_H = 1.2;
const FRAME_HALF = 0.27;
const BASE_Y = 0.18;
const MAIN_W = 1.0, MAIN_D = 0.64, MAIN_H = 1.9;
const UPPER_W = 0.84, UPPER_D = 0.52, UPPER_H = 0.5;
const CENTER_Z = -0.55;

const portalCache = new Map<number, THREE.ShaderMaterial>();
const orbCache = new Map<number, THREE.MeshStandardMaterial>();

/** The warm light inside the portal: orange, brightest low and in the middle, drifting slowly. */
function portalMaterial(style: MonolithStyle): THREE.ShaderMaterial {
  let material = portalCache.get(style.stone);
  if (!material) {
    material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow,
        uCore: { value: new THREE.Color(...style.core) }, uEdge: { value: new THREE.Color(...style.edge) }
      },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        void main() {
          vLocal = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uGlow;
        uniform vec3 uCore;
        uniform vec3 uEdge;
        varying vec3 vLocal;
        void main() {
          // vLocal: x in [-0.18, 0.18], y in [0, 1.2]
          float mid = 1.0 - smoothstep(0.0, 0.2, abs(vLocal.x));
          float low = 1.0 - smoothstep(0.0, 1.25, vLocal.y);
          float k = clamp(mid * 0.65 + low * 0.55, 0.0, 1.0);
          float drift = 0.94 + 0.06 * sin(vLocal.y * 7.0 - uTime * 0.7 + vLocal.x * 9.0);
          vec3 col = mix(uEdge, uCore, k) * drift;
          // Warm by day, a little brighter at night; stays below the bloom threshold
          gl_FragColor = vec4(col * (0.78 + 0.22 * uGlow), 1.0);
        }
      `
    });
    portalCache.set(style.stone, material);
  }
  return material;
}

function orbMaterial(color: number): THREE.MeshStandardMaterial {
  let material = orbCache.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1, roughness: 0.3 });
    material.onBeforeCompile = shader => {
      shader.uniforms.uGlow = dreamFxUniforms.uGlow;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance *= 0.35 + smoothstep(0.12, 0.6, uGlow) * 0.75;`);
    };
    material.customProgramCacheKey = () => 'dreamcore-surreal-chapel-orb-v1';
    orbCache.set(color, material);
  }
  return material;
}

function box(batch: StaticGeometryBatcher, material: THREE.Material, size: Point, pos: Point): void {
  batch.add(material, new THREE.BoxGeometry(...size), { pos });
}

/** Round-arched opening or frame outline standing on y = 0: a U-shaped ring when `inner` is given. */
function archOutline(outer: number, inner: number | null, spring: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-outer, 0);
  if (inner === null) {
    s.lineTo(outer, 0);
    s.lineTo(outer, spring);
    s.absarc(0, spring, outer, 0, Math.PI, false);
    s.lineTo(-outer, 0);
    return s;
  }
  s.lineTo(-inner, 0);
  s.lineTo(-inner, spring);
  s.absarc(0, spring, inner, Math.PI, 0, true);
  s.lineTo(inner, 0);
  s.lineTo(outer, 0);
  s.lineTo(outer, spring);
  s.absarc(0, spring, outer, 0, Math.PI, false);
  s.lineTo(-outer, 0);
  return s;
}

export function buildSurrealChapel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const style = STYLES[seed % STYLES.length];
  const stone = pastelMaterial(style.stone);
  const pale = pastelMaterial(new THREE.Color(style.stone).lerp(new THREE.Color(0xffffff), 0.42).getHex());
  const rib = pastelMaterial(new THREE.Color(style.stone).lerp(new THREE.Color(0xffffff), 0.28).getHex());
  const cream = pastelMaterial(0xf6ead6);

  // Stepped plinth, stairs on the south side
  box(batch, cream, [1.96, 0.06, 2.86], [0, 0.03, 0]);
  box(batch, pale, [1.8, 0.06, 2.5], [0, 0.09, -0.1]);
  box(batch, cream, [1.56, 0.06, 2.05], [0, 0.15, -0.3]);
  box(batch, pale, [0.7, 0.04, 0.22], [0, 0.04, 1.5 - 0.0]);

  const zc = CENTER_Z;
  const front = zc + MAIN_D / 2;
  const upperY = BASE_Y + MAIN_H;
  const topY = upperY + UPPER_H;

  // Main body with a base band, then a setback tier and a crown slab
  box(batch, rib, [MAIN_W + 0.08, 0.07, MAIN_D + 0.08], [0, BASE_Y + 0.035, zc]);
  box(batch, stone, [MAIN_W, MAIN_H, MAIN_D], [0, BASE_Y + MAIN_H / 2, zc]);
  box(batch, rib, [MAIN_W + 0.05, 0.04, MAIN_D + 0.05], [0, upperY + 0.02, zc]);
  box(batch, stone, [UPPER_W, UPPER_H, UPPER_D], [0, upperY + UPPER_H / 2, zc]);
  box(batch, pale, [UPPER_W + 0.07, 0.045, UPPER_D + 0.07], [0, topY + 0.0225, zc]);
  box(batch, rib, [UPPER_W - 0.1, 0.03, UPPER_D - 0.1], [0, topY + 0.06, zc]);

  // Fine vertical ribs on the sides and the back, and on the front beside the portal
  const ribW = 0.022, ribD = 0.02;
  const ribRun = (w: number, d: number, y: number, h: number, skip: (x: number) => boolean) => {
    for (let x = -w / 2 + 0.05; x <= w / 2 - 0.04; x += 0.055) {
      if (skip(x)) continue;
      box(batch, rib, [ribW, h, ribD], [x, y + h / 2, zc + d / 2 + ribD / 2 - 0.004]);
      box(batch, rib, [ribW, h, ribD], [x, y + h / 2, zc - d / 2 - ribD / 2 + 0.004]);
    }
    for (let z = -d / 2 + 0.05; z <= d / 2 - 0.04; z += 0.055) {
      box(batch, rib, [ribD, h, ribW], [w / 2 + ribD / 2 - 0.004, y + h / 2, zc + z]);
      box(batch, rib, [ribD, h, ribW], [-w / 2 - ribD / 2 + 0.004, y + h / 2, zc + z]);
    }
  };
  // (front ribs skip the portal frame; the back and sides run the full height)
  ribRun(MAIN_W, MAIN_D, BASE_Y + 0.09, MAIN_H - 0.15, x => Math.abs(x) < FRAME_HALF + 0.06);
  ribRun(UPPER_W, UPPER_D, upperY + 0.06, UPPER_H - 0.1, () => false);

  // Echoes: lower slabs stepping down on each side
  const echoes = [
    { x: MAIN_W / 2 + 0.12, w: 0.16, h: 1.4, d: 0.5, y: BASE_Y },
    { x: MAIN_W / 2 + 0.3, w: 0.13, h: 0.78, d: 0.4, y: 0.12 }
  ];
  for (const side of [-1, 1]) {
    for (const echo of echoes) {
      box(batch, stone, [echo.w, echo.h, echo.d], [side * echo.x, echo.y + echo.h / 2, zc]);
      box(batch, pale, [echo.w + 0.04, 0.03, echo.d + 0.04], [side * echo.x, echo.y + echo.h + 0.015, zc]);
      for (const dz of [-1, 1]) box(batch, rib, [0.02, echo.h - 0.12, 0.016], [side * echo.x, echo.y + echo.h / 2, zc + dz * (echo.d / 2 + 0.006)]);
    }
  }

  // Portal: a raised arched frame, a threshold slab and low light posts either side
  const spring = PORTAL_H - PORTAL_HALF;
  const frame = new THREE.ExtrudeGeometry(archOutline(FRAME_HALF, PORTAL_HALF, spring), {
    depth: 0.06, bevelEnabled: false, curveSegments: 28
  });
  batch.add(pale, frame, { pos: [0, BASE_Y + 0.07, front] });
  box(batch, pale, [0.5, 0.035, 0.24], [0, BASE_Y + 0.0175, front + 0.1]);
  box(batch, rib, [0.62, 0.025, 0.36], [0, BASE_Y + 0.0125, front + 0.16]);
  for (const side of [-1, 1]) {
    batch.add(rib, new THREE.CylinderGeometry(0.022, 0.03, 0.26, 12), { pos: [side * 0.42, BASE_Y + 0.13, front + 0.2] });
    batch.add(pale, new THREE.CylinderGeometry(0.036, 0.036, 0.02, 12), { pos: [side * 0.42, BASE_Y + 0.27, front + 0.2] });
  }
  batch.flushInto(group);

  const portal = new THREE.Mesh(new THREE.ShapeGeometry(archOutline(PORTAL_HALF, null, spring), 24), portalMaterial(style));
  portal.position.set(0, BASE_Y + 0.07, front + 0.003);
  portal.userData.noAO = true;
  group.add(portal);
  // Warm light spilling south onto the forecourt
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.2), spillMaterial());
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(0, BASE_Y + 0.045, front + 0.5);
  spill.userData.noAO = true;
  group.add(spill);
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), orbMaterial(style.orb));
    lamp.position.set(side * 0.42, BASE_Y + 0.305, front + 0.2);
    lamp.userData.noAO = true;
    group.add(lamp);
  }

  // A thin ring and a small orb hover above the crown
  const hoverY = topY + 0.36;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.008, 8, 56), pale);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 20, 14), orbMaterial(style.orb));
  ring.userData.noAO = orb.userData.noAO = true;
  ring.castShadow = false;
  group.add(ring, orb);
  group.userData.animateRide = (elapsed: number) => {
    const bob = Math.sin(elapsed * 0.7 + seed) * 0.035;
    orb.position.set(0, hoverY + bob, zc);
    ring.position.set(0, hoverY + bob, zc);
    ring.rotation.set(Math.PI / 2 + Math.sin(elapsed * 0.3) * 0.22, elapsed * 0.35, Math.cos(elapsed * 0.25) * 0.2);
  };
  group.userData.animateRide(0);

  group.userData.nightLightOffset = new THREE.Vector3(0, 0.7, front + 0.5);
  group.userData.nightLightColor = 0xffa060;
  group.userData.nightLightPriority = 1.2;
  return group;
}

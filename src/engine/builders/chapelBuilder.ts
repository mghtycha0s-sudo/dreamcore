import * as THREE from 'three';
import { withMaterialShimmer } from '../shaders/materialShimmer';
import { addSeat } from '../seats';
import { StaticGeometryBatcher, dreamFxUniforms, orbMaterial, pastelMaterial } from './buildingBuilders';

/*
 * Traumkapelle: a quiet pastel chapel with tall stained-glass windows, a rose
 * window and a bell tower whose bell has no clapper and sways without a sound.
 * No religious symbols: the spire ends in a softly glowing orb. Träumer go in
 * and sit on the pews; at night the glass glows from inside.
 */

type Point = [number, number, number];

const CHAPEL_STYLES = [
  { wall: 0xf5d9e4, roof: 0xb49ad8, trim: 0xfff3e2, orb: 0xf3a7c8 },
  { wall: 0xdde5f7, roof: 0x93b6e2, trim: 0xfdf6ee, orb: 0xa9c8f5 },
  { wall: 0xf3e6c8, roof: 0x8fc7ad, trim: 0xfff5e6, orb: 0xf5d48c }
];
const GLASS = [0xf7a8c4, 0xc3a6f0, 0x9cc8f2, 0xa6e0c4, 0xf6d98a];
const DOOR_GLOW = 0xffd2a0;
const BRASS = 0xd9b26f;

const glassCache = new Map<number, THREE.MeshStandardMaterial>();
let brassMat: THREE.MeshPhysicalMaterial | undefined;

/** Pastel glass: a faint shine by day, glowing from inside as the night deepens. */
function stainedGlass(color: number): THREE.MeshStandardMaterial {
  let material = glassCache.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 1, roughness: 0.18, metalness: 0.05
    });
    material.onBeforeCompile = shader => {
      shader.uniforms.uGlow = dreamFxUniforms.uGlow;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance *= 0.22 + smoothstep(0.12, 0.6, uGlow) * 0.75;`);
    };
    material.customProgramCacheKey = () => 'dreamcore-stained-glass-v1';
    glassCache.set(color, material);
  }
  return material;
}

function brass(): THREE.MeshPhysicalMaterial {
  return brassMat ??= withMaterialShimmer(new THREE.MeshPhysicalMaterial({
    color: BRASS, metalness: 0.55, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25
  }), 'metal');
}

function box(batch: StaticGeometryBatcher, material: THREE.Material, size: Point, pos: Point, rot?: Point): void {
  batch.add(material, new THREE.BoxGeometry(...size), { pos, rot });
}

/** Window outline: straight sides and a round top, standing on y = 0. */
function archShape(w: number, h: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(w / 2, h - w / 2);
  shape.absarc(0, h - w / 2, w / 2, 0, Math.PI, false);
  shape.lineTo(-w / 2, 0);
  return shape;
}

function arch(batch: StaticGeometryBatcher, material: THREE.Material, w: number, h: number, pos: Point, rotY: number): void {
  batch.add(material, new THREE.ShapeGeometry(archShape(w, h), 10), { pos, rot: [0, rotY, 0] });
}

export function buildDreamChapel(seed: number): THREE.Group {
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const style = CHAPEL_STYLES[seed % CHAPEL_STYLES.length];
  const wall = pastelMaterial(style.wall);
  const roof = pastelMaterial(style.roof);
  const trim = pastelMaterial(style.trim);
  const glassAt = (i: number) => stainedGlass(GLASS[(i + seed) % GLASS.length]);

  // Plinth and front steps
  const y0 = 0.1;
  box(batch, trim, [1.3, y0, 2.84], [0, y0 / 2, 0]);
  box(batch, trim, [0.56, 0.06, 0.16], [0, 0.03, 1.47]);

  // Nave: a house-shaped hall, front at z = 0.8, back at z = -0.95
  const w = 1.04, H = 0.8, gh = 0.46, front = 0.8, back = -0.95;
  const L = front - back, zc = (front + back) / 2;
  const hall = new THREE.Shape();
  hall.moveTo(-w / 2, 0);
  hall.lineTo(w / 2, 0);
  hall.lineTo(w / 2, H);
  hall.lineTo(0, H + gh);
  hall.lineTo(-w / 2, H);
  hall.lineTo(-w / 2, 0);
  const hallGeo = new THREE.ExtrudeGeometry(hall, { depth: L, bevelEnabled: false });
  hallGeo.translate(0, 0, -L / 2);
  batch.add(wall, hallGeo, { pos: [0, y0, zc] });
  box(batch, trim, [w + 0.04, 0.05, L + 0.02], [0, y0 + 0.025, zc]);
  box(batch, trim, [w + 0.03, 0.035, L + 0.01], [0, y0 + H - 0.02, zc]);

  // Steep roof: two slabs with an overhang and a cream ridge
  const theta = Math.atan2(gh, w / 2);
  const slope = Math.hypot(w / 2, gh);
  const over = 0.09, thick = 0.05;
  for (const side of [-1, 1]) {
    const len = slope + over;
    const cx = side * (w / 4 + Math.cos(theta) * over / 2 + Math.sin(theta) * thick / 2);
    const cy = y0 + H + gh / 2 - Math.sin(theta) * over / 2 + Math.cos(theta) * thick / 2;
    box(batch, roof, [len, thick, L + 0.14], [cx, cy, zc], [0, 0, -side * theta]);
  }
  box(batch, trim, [0.06, 0.05, L + 0.16], [0, y0 + H + gh + 0.03, zc]);

  // Rounded apse at the back with a half-cone roof
  const apseR = 0.38;
  batch.add(wall, new THREE.CylinderGeometry(apseR, apseR, H, 20, 1, false, Math.PI / 2, Math.PI), { pos: [0, y0 + H / 2, back] });
  batch.add(roof, new THREE.ConeGeometry(apseR + 0.07, 0.36, 20, 1, false, Math.PI / 2, Math.PI), { pos: [0, y0 + H + 0.17, back] });
  for (let k = 0; k < 3; k++) {
    const a = Math.PI * (0.75 + k * 0.25);
    arch(batch, glassAt(k + 3), 0.1, 0.34, [Math.sin(a) * (apseR + 0.004), y0 + 0.24, back + Math.cos(a) * (apseR + 0.004)], a);
  }

  // Tall arched windows along both sides, framed in cream, with buttresses between
  const winW = 0.16, winH = 0.5, winY = y0 + 0.17;
  const slots = [-0.68, -0.23, 0.23, 0.68];
  for (const side of [-1, 1]) {
    const x = side * (w / 2);
    const rotY = side * Math.PI / 2;
    slots.forEach((dz, i) => {
      const z = zc + dz;
      arch(batch, trim, winW + 0.05, winH + 0.04, [x + side * 0.002, winY - 0.02, z], rotY);
      arch(batch, glassAt(i + (side > 0 ? 2 : 0)), winW, winH, [x + side * 0.005, winY, z], rotY);
      box(batch, trim, [0.008, winH * 0.82, 0.012], [x + side * 0.008, winY + winH * 0.41, z]);
      box(batch, trim, [0.008, 0.012, winW], [x + side * 0.008, winY + winH * 0.42, z]);
    });
    for (const dz of [-0.9, -0.455, 0, 0.455]) {
      box(batch, wall, [0.07, 0.56, 0.09], [x + side * 0.035, y0 + 0.28, zc + dz]);
      box(batch, trim, [0.08, 0.03, 0.1], [x + side * 0.038, y0 + 0.575, zc + dz]);
    }
  }

  // Front gable: rose window of six coloured petals
  const roseY = y0 + H + 0.12, roseZ = front + 0.004, roseR = 0.15;
  batch.add(trim, new THREE.CircleGeometry(roseR + 0.03, 28), { pos: [0, roseY, roseZ - 0.002] });
  for (let k = 0; k < 6; k++) {
    batch.add(glassAt(k), new THREE.CircleGeometry(roseR, 6, k * Math.PI / 3, Math.PI / 3), { pos: [0, roseY, roseZ] });
  }
  batch.add(trim, new THREE.CircleGeometry(0.035, 12), { pos: [0, roseY, roseZ + 0.002] });

  // Bell tower in front of the nave, door at its foot
  const tw = 0.44, tz = 1.0, tH = 1.52, tf = tz + tw / 2;
  box(batch, wall, [tw, tH, tw], [0, y0 + tH / 2, tz]);
  box(batch, trim, [tw + 0.04, 0.05, tw + 0.04], [0, y0 + 0.025, tz]);
  for (const y of [y0 + 0.86, y0 + tH]) box(batch, trim, [tw + 0.04, 0.04, tw + 0.04], [0, y, tz]);
  // Open door with warm light inside, cream arch, two lanterns
  arch(batch, trim, 0.27, 0.45, [0, y0, tf + 0.002], 0);
  arch(batch, stainedGlass(DOOR_GLOW), 0.21, 0.4, [0, y0, tf + 0.005], 0);
  for (const sx of [-1, 1]) {
    box(batch, brass(), [0.03, 0.06, 0.03], [sx * 0.19, y0 + 0.36, tf + 0.03]);
    batch.add(orbMaterial(0xffd2a0), new THREE.SphereGeometry(0.03, 10, 8), { pos: [sx * 0.19, y0 + 0.31, tf + 0.035] });
  }
  // Small round window above the door, arched slits higher up on every side
  batch.add(trim, new THREE.CircleGeometry(0.075, 20), { pos: [0, y0 + 0.66, tf + 0.002] });
  batch.add(glassAt(1), new THREE.CircleGeometry(0.058, 20), { pos: [0, y0 + 0.66, tf + 0.004] });
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2;
    const d = tw / 2 + 0.003;
    arch(batch, glassAt(k + 2), 0.08, 0.26, [Math.sin(a) * d, y0 + 1.0, tz + Math.cos(a) * d], a);
  }
  // Belfry: four slim posts under a cap, then a four-sided spire with a glowing orb
  const bY = y0 + tH, bH = 0.36;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(batch, trim, [0.06, bH, 0.06], [sx * (tw / 2 - 0.03), bY + bH / 2, tz + sz * (tw / 2 - 0.03)]);
    }
  }
  box(batch, trim, [tw + 0.06, 0.05, tw + 0.06], [0, bY + bH + 0.025, tz]);
  batch.add(roof, new THREE.ConeGeometry(tw * 0.78, 0.72, 4), { pos: [0, bY + bH + 0.41, tz], rot: [0, Math.PI / 4, 0] });
  box(batch, brass(), [0.018, 0.14, 0.018], [0, bY + bH + 0.82, tz]);
  batch.add(orbMaterial(style.orb), new THREE.SphereGeometry(0.06, 14, 10), { pos: [0, bY + bH + 0.93, tz] });

  // Inside: two rows of pews facing the apse (seen only through the door)
  const pew = pastelMaterial(0xd8b9a0);
  const rows = [0.45, 0.15, -0.15, -0.45];
  for (const z of rows) {
    for (const x of [-0.24, 0.24]) {
      box(batch, pew, [0.34, 0.03, 0.08], [x, y0 + 0.11, zc + z + 0.2]);
      box(batch, pew, [0.34, 0.1, 0.02], [x, y0 + 0.16, zc + z + 0.25]);
    }
  }
  batch.flushInto(group);

  // The bell has no clapper: it only sways, without a sound
  const bell = new THREE.Group();
  bell.position.set(0, bY + bH - 0.03, tz);
  const bellGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.05, -0.01), new THREE.Vector2(0.07, -0.06),
    new THREE.Vector2(0.08, -0.15), new THREE.Vector2(0.11, -0.2), new THREE.Vector2(0.115, -0.215),
    new THREE.Vector2(0.0, -0.215)
  ], 18);
  bell.add(new THREE.Mesh(bellGeo, brass()));
  group.add(bell);
  group.userData.animateRide = (elapsed: number) => {
    bell.rotation.x = Math.sin(elapsed * 0.7 + seed) * 0.16;
  };

  group.userData.nightLightOffset = new THREE.Vector3(0, 0.45, 1.35);
  group.userData.nightLightColor = 0xffc89a;
  group.userData.nightLightPriority = 1.0;

  for (const z of rows) {
    for (const x of [-0.24, 0.24]) {
      addSeat(group, { object: group, local: new THREE.Vector3(x, y0 + 0.13, zc + z + 0.2), face: new THREE.Vector3(0, 0, -1), pose: 'sit' });
    }
  }
  return group;
}

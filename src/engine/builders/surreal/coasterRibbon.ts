import * as THREE from 'three';
import { dreamFxUniforms, type StaticGeometryBatcher } from '../buildingBuilders';
import { calmGlow, mysticGold, satin, stoneOf } from './mysticKit';

/*
 * Shared look of all coaster tracks in Surreal-Test (Turmbahn, Portalbahn and
 * the free-build track tiles): one continuous rosé band with a pale upper edge,
 * and slim gate arches where the track runs high. Style reference: the Moon
 * House (calm surfaces, soft rounded edges, sparse rose-gold lines).
 *
 * Only the look of rail and supports lives here. Curves, timing, cars and
 * seats stay in the builders and are not touched. The previous track looks are
 * kept in the builders as `ORIGINAL_…` functions and are still drawn in the
 * "Original" view.
 */

/** First rosé tones of the band (too close to the stucco walls to read); kept for rollback. */
export const ORIGINAL_RIBBON_ROSES = [0xdc94a2, 0xd28ca8, 0xe29c98] as const;
/** Rosé tones of the band, by seed: a clear rosé, rosé-mauve and coral rosé that stand off cream and stucco. */
export const RIBBON_ROSES = [0xd9708c, 0xc56fa4, 0xe07a7e] as const;
/** The band is drawn this much wider than the given size; the top stays where the cars ride. */
export const RIBBON_WIDEN = 1.5;
/** Distance between the light pearls along both sides of the band. */
export const RIBBON_PEARL_STEP = 0.24;
/** First pale upper edge (plain cream satin, no glow); kept for rollback. */
export const ORIGINAL_RIBBON_CAP = 0xfbf1e8;
/** The centre line of the band: a warm mother-of-pearl white. */
export const RIBBON_CAP = 0xf8e4d6;
/** Width of the centre line as a share of `capWidth` (first version: 0.36, at least 0.035). */
export const RIBBON_LINE_SHARE = 0.27;
export const RIBBON_LINE_MIN = 0.026;
/** Porcelain of the gate arches and slim posts. */
export const ARCH_PORCELAIN = 0xf6e6dc;
/** Pale stone of the arch feet. */
export const ARCH_FOOT = 0xf5dfcd;

export interface RibbonSize {
  /** Width and height of the rosé body. */
  width: number;
  height: number;
  /** Centre of the body along the track's `up` axis. */
  centre: number;
  /** Width and height of the pale upper edge; it sits on top of the body, a little sunk in. */
  capWidth: number;
  capHeight: number;
}

export interface RibbonMaterials {
  body: THREE.Material;
  cap: THREE.Material;
}

export function ORIGINAL_ribbonMaterials(seed: number): RibbonMaterials {
  return { body: satin(RIBBON_ROSES[seed % RIBBON_ROSES.length]), cap: satin(ORIGINAL_RIBBON_CAP) };
}

export function ribbonMaterials(seed: number): RibbonMaterials {
  return { body: satin(RIBBON_ROSES[seed % RIBBON_ROSES.length]), cap: pearlLineMaterial() };
}

let pearlLine: THREE.MeshStandardMaterial | undefined;
/**
 * Warm mother-of-pearl centre line. By day it is plain satin pearl; with the
 * evening glow it begins to shine very softly, with a slow sheen running along
 * the track. Stays well below the bloom threshold, no light source.
 */
function pearlLineMaterial(): THREE.MeshStandardMaterial {
  if (pearlLine) return pearlLine;
  const material = new THREE.MeshStandardMaterial({
    color: RIBBON_CAP, emissive: 0xffd8c2, emissiveIntensity: 0.55, roughness: 0.32, metalness: 0.04
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.uGlow = dreamFxUniforms.uGlow;
    shader.uniforms.uTime = dreamFxUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLinePos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLinePos = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;\nuniform float uTime;\nvarying vec3 vLinePos;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float lineSheen = 0.8 + 0.2 * sin(uTime * 0.7 - (vLinePos.x + vLinePos.z) * 2.3);
        totalEmissiveRadiance *= smoothstep(0.18, 0.7, uGlow) * lineSheen;`);
  };
  material.customProgramCacheKey = () => 'dreamcore-ribbon-pearl-line-v1';
  pearlLine = material;
  return material;
}

/** Writes position, tangent and sideways axis of the track at `u` (0..1). */
export type TrackFrame = (u: number, point: THREE.Vector3, tangent: THREE.Vector3, right: THREE.Vector3) => void;

/** A rounded rectangle as a loop of section points, counter-clockwise in (right, up). */
function roundedSection(width: number, height: number, radius: number, cornerSteps = 3): [number, number][] {
  const r = Math.min(radius, width / 2, height / 2);
  const cx = width / 2 - r, cy = height / 2 - r;
  const corners: [number, number, number][] = [[cx, cy, 0], [-cx, cy, 1], [-cx, -cy, 2], [cx, -cy, 3]];
  const points: [number, number][] = [];
  for (const [x, y, quarter] of corners) {
    for (let k = 0; k <= cornerSteps; k++) {
      const a = (quarter + k / cornerSteps) * Math.PI / 2;
      points.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
  }
  return points;
}

/**
 * Sweeps a closed section along the track. The frame comes from the builder,
 * so level beams, banked rails and loops (fixed sideways axis) all fit. Open
 * tracks get flat end caps.
 */
export function sweepSection(
  frame: TrackFrame, section: [number, number][], offsetUp: number, steps: number, closed: boolean, offsetRight = 0
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3();
  const n = section.length;
  const rings = closed ? steps : steps + 1;
  for (let i = 0; i < rings; i++) {
    frame(i / steps, p, t, r);
    t.normalize();
    // Right-handed (right, up, tangent), whatever the builder passed
    u.crossVectors(t, r).normalize();
    r.crossVectors(u, t).normalize();
    for (const [xx, y] of section) {
      const x = xx + offsetRight;
      const yy = y + offsetUp;
      positions.push(p.x + r.x * x + u.x * yy, p.y + r.y * x + u.y * yy, p.z + r.z * x + u.z * yy);
    }
  }
  for (let i = 0; i < steps; i++) {
    const a = i * n, b = ((i + 1) % rings) * n;
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      // (this, next around, next along) faces outwards in a right-handed frame
      indices.push(a + k, a + k1, b + k, a + k1, b + k1, b + k);
    }
  }
  if (!closed) {
    for (const [ring, flip] of [[0, true], [rings - 1, false]] as const) {
      const base = ring * n;
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < n; k++) {
        cx += positions[(base + k) * 3]; cy += positions[(base + k) * 3 + 1]; cz += positions[(base + k) * 3 + 2];
      }
      const centre = positions.length / 3;
      positions.push(cx / n, cy / n, cz / n);
      for (let k = 0; k < n; k++) {
        const k1 = (k + 1) % n;
        if (flip) indices.push(centre, base + k1, base + k);
        else indices.push(centre, base + k, base + k1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * The continuous rosé band: 1.5 times as wide as the given size, a pale pearl
 * upper edge, a rose-gold line along both top edges and a string of small light
 * pearls along both sides (they glow at dusk). The top stays at the given height,
 * so the cars ride exactly as before.
 */
export function addRibbon(
  batch: StaticGeometryBatcher, mats: RibbonMaterials, frame: TrackFrame, size: RibbonSize, steps: number, closed: boolean
): void {
  const width = size.width * RIBBON_WIDEN;
  const soft = Math.min(size.height, width) * 0.32;
  batch.add(mats.body, sweepSection(frame, roundedSection(width, size.height, soft), size.centre, steps, closed));
  // A fine pearl line down the middle: from above the band reads rosé, not cream
  const capW = Math.max(RIBBON_LINE_MIN, size.capWidth * RIBBON_LINE_SHARE);
  const capY = size.centre + size.height / 2 + size.capHeight / 2 - size.capHeight * 0.35;
  batch.add(mats.cap, sweepSection(frame, roundedSection(capW, size.capHeight, size.capHeight * 0.45), capY, steps, closed));
  // Rose-gold lines on both upper edges of the rosé body
  const edge = roundedSection(0.014, 0.014, 0.006, 2);
  const edgeY = size.centre + size.height / 2 - 0.004;
  for (const side of [-1, 1]) {
    batch.add(mysticGold(), sweepSection(frame, edge, edgeY, steps, closed, side * (width / 2 - 0.004)));
  }
  // A string of light pearls along both sides, evenly spaced by arc length
  const pearl = calmGlow(0xffe4cc);
  const ball = new THREE.SphereGeometry(0.021, 8, 6);
  const p = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3();
  const last = new THREE.Vector3();
  let run = RIBBON_PEARL_STEP / 2;
  for (let i = 0; i <= steps; i++) {
    frame(Math.min(1, i / steps), p, t, r);
    if (i > 0) run += p.distanceTo(last);
    last.copy(p);
    if (run < RIBBON_PEARL_STEP || (closed && i === steps)) continue;
    run = 0;
    t.normalize();
    u.crossVectors(t, r).normalize();
    r.crossVectors(u, t).normalize();
    for (const side of [-1, 1]) {
      const q = p.clone().addScaledVector(r, side * (width / 2 + 0.012)).addScaledVector(u, size.centre);
      batch.addRepeated(pearl, ball, { pos: q.toArray() as [number, number, number] });
    }
  }
}

/** Bottom of the band along `up`, for supports that should meet it. */
export function ribbonUnderside(size: RibbonSize): number {
  return size.centre - size.height / 2;
}

export interface GateArch {
  /** Half the clear opening between the legs. */
  half: number;
  /** Leg and crown thickness in the arch's plane. */
  leg: number;
  /** Thickness along the track. */
  depth: number;
}

/** Slim proportions used by all three coasters. */
export const SLIM_ARCH: GateArch = { half: 0.13, leg: 0.042, depth: 0.05 };

const ARCH_BEVEL = 0.01;

/** Lowest crown height a gate arch needs to keep its slim proportions. */
export function archFits(crownTop: number, arch: GateArch = SLIM_ARCH, ground = 0): boolean {
  return crownTop - ground - arch.half - arch.leg >= 0.22;
}

/**
 * A slim gate arch standing across the track: two legs and a round head in
 * porcelain, a thin gold line along the opening on both faces, pale feet.
 * `crownTop` is the height of the outer crown, `across` the horizontal
 * sideways direction of the track there. Returns the height of the inner
 * crown (the top of the opening).
 */
export function addGateArch(
  batch: StaticGeometryBatcher, x: number, z: number, ground: number, crownTop: number, across: THREE.Vector3,
  arch: GateArch = SLIM_ARCH, body: THREE.Material = satin(ARCH_PORCELAIN)
): number {
  const { half: a, leg: w, depth } = arch;
  across = across.clone().setY(0).normalize();
  const outer = a + w;
  // The bevel grows the outline, so the shape itself stays that much inside
  const top = crownTop - ground - ARCH_BEVEL;
  const spring = top - outer;
  const shape = new THREE.Shape();
  shape.moveTo(-outer, 0);
  shape.lineTo(-a, 0);
  shape.lineTo(-a, spring);
  for (let i = 1; i <= 16; i++) {
    const t = Math.PI * (1 - i / 16);
    shape.lineTo(a * Math.cos(t), spring + a * Math.sin(t));
  }
  shape.lineTo(a, 0);
  shape.lineTo(outer, 0);
  shape.lineTo(outer, spring);
  for (let i = 1; i <= 16; i++) {
    const t = Math.PI * (i / 16);
    shape.lineTo(outer * Math.cos(t), spring + outer * Math.sin(t));
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * ARCH_BEVEL, bevelEnabled: true, bevelThickness: ARCH_BEVEL, bevelSize: ARCH_BEVEL,
    bevelSegments: 2, curveSegments: 16
  });
  geo.translate(0, 0, -(depth - 2 * ARCH_BEVEL) / 2);
  const rotY = Math.atan2(-across.z, across.x);
  batch.add(body, geo, { pos: [x, ground, z], rot: [0, rotY, 0] });

  // A thin gold line along the opening, on both faces
  const along = new THREE.Vector3(-across.z, 0, across.x).normalize();
  for (const face of [-1, 1]) {
    const off = face * (depth / 2 + 0.002);
    batch.add(mysticGold(), new THREE.TorusGeometry(a + 0.012, 0.0055, 5, 24, Math.PI), {
      pos: [x + along.x * off, ground + spring, z + along.z * off], rot: [0, rotY, 0]
    });
  }
  // Pale feet
  const foot = stoneOf(ARCH_FOOT);
  for (const side of [-1, 1]) {
    const c = side * (a + w / 2);
    batch.add(foot, new THREE.BoxGeometry(w + 0.04, 0.045, depth + 0.04), {
      pos: [x + across.x * c, ground + 0.0225, z + across.z * c], rot: [0, rotY, 0]
    });
  }
  return ground + spring + a;
}

/** A slim porcelain post for the low stretches, with a pale foot. */
export function addSlimPost(
  batch: StaticGeometryBatcher, x: number, z: number, ground: number, top: number, body: THREE.Material = satin(ARCH_PORCELAIN)
): void {
  const h = top - ground;
  if (h <= 0.02) return;
  batch.add(body, new THREE.CylinderGeometry(0.02, 0.028, h, 10), { pos: [x, ground + h / 2, z] });
  batch.add(stoneOf(ARCH_FOOT), new THREE.CylinderGeometry(0.045, 0.055, 0.045, 12), { pos: [x, ground + 0.0225, z] });
  batch.add(mysticGold(), new THREE.CylinderGeometry(0.03, 0.022, 0.014, 10), { pos: [x, top - 0.007, z] });
}

/** A small calm light pearl, e.g. under the crown of a Portalbahn arch. */
export function addArchPearl(batch: StaticGeometryBatcher, x: number, y: number, z: number, color = 0xffe6bc): void {
  batch.add(calmGlow(color), new THREE.SphereGeometry(0.022, 10, 8), { pos: [x, y, z] });
}

/**
 * Groups neighbouring high supports in pairs: one arch takes the place of two
 * pillars. `positions` are along the track in riding order; `kind` says which
 * are high, low or left out (a gap, e.g. inside a tower, breaks a pair).
 * Returns the positions for arches (the middle of each pair) and the low ones.
 */
export function pairHighSupports(
  positions: number[], kind: (value: number) => 'high' | 'low' | 'skip'
): { arches: number[]; rest: number[] } {
  const arches: number[] = [], rest: number[] = [];
  let run: number[] = [];
  const close = () => {
    for (let i = 0; i < run.length; i += 2) {
      arches.push(i + 1 < run.length ? (run[i] + run[i + 1]) / 2 : run[i]);
    }
    run = [];
  };
  for (const value of positions) {
    const k = kind(value);
    if (k === 'high') {
      run.push(value);
      continue;
    }
    close();
    if (k === 'low') rest.push(value);
  }
  close();
  return { arches, rest };
}

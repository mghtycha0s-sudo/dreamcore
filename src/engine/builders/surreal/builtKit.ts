import * as THREE from 'three';
import { PASTEL, StaticGeometryBatcher, pastelMaterial } from '../buildingBuilders';

/*
 * Parts for rides that look built like the city's houses: the same matte
 * pastel stucco in the house colours, cream trim and plinths, roofs in the
 * wall colour lightened towards cream, solid forms instead of wire and glass.
 * The dream lives in a few accents only (ribbed towers, calm lights, portals).
 */

export type Point = [number, number, number];
export const UP = new THREE.Vector3(0, 1, 0);

/** Three looks by seed: wall, a deeper tone of it, a calm accent (house bands). */
export const BUILT_STYLES = [
  { wall: PASTEL.salmon, deep: PASTEL.coral, accent: 0xbfcab2 },  // salmon, coral, sage
  { wall: PASTEL.peach, deep: 0xe99c78, accent: 0xecbcc3 },       // peach, terracotta-peach, blush
  { wall: PASTEL.pink, deep: PASTEL.rose, accent: 0xf2cb9f }      // pink, rose, apricot
] as const;
export type BuiltStyle = { readonly wall: number; readonly deep: number; readonly accent: number };

/**
 * A pale pearl / silk look for rides that may stand out as a light piece:
 * warm pearl walls, a champagne deeper tone and a blush accent.
 */
export const PEARL_STYLE: BuiltStyle = { wall: 0xf8eee4, deep: 0xe6d3bd, accent: 0xf1d2cc };

export const CREAM = PASTEL.cream;

export function stucco(color: number): THREE.Material {
  return pastelMaterial(color);
}

/** The wall colour lightened towards cream, as the house roofs are. */
export function roofTone(color: number, t = 0.45): number {
  return new THREE.Color(color).lerp(new THREE.Color(CREAM), t).getHex();
}

export function box(batch: StaticGeometryBatcher, mat: THREE.Material, size: Point, pos: Point, rotY = 0): void {
  batch.add(mat, new THREE.BoxGeometry(...size), { pos, rot: [0, rotY, 0] });
}

export function beam(
  batch: StaticGeometryBatcher, mat: THREE.Material, from: THREE.Vector3, to: THREE.Vector3, size: number, sides = 4
): void {
  const delta = to.clone().sub(from);
  const rot = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize()));
  batch.add(mat, new THREE.CylinderGeometry(size, size, delta.length(), sides), {
    pos: from.clone().lerp(to, 0.5).toArray(), rot: [rot.x, rot.y, rot.z]
  });
}

/** A flat, thick ring (annulus) in the XY plane, `depth` thick along Z, centred. */
export function annulus(inner: number, outer: number, depth: number, segments = 64): THREE.BufferGeometry {
  const shape = new THREE.Shape().absarc(0, 0, outer, 0, Math.PI * 2, false);
  shape.holes.push(new THREE.Path().absarc(0, 0, inner, 0, Math.PI * 2, true));
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: segments });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/**
 * Sweeps a solid rectangular section (`width` across, `height` up) along a
 * closed path, kept level (no twist): a track that reads as a built beam.
 */
export function sweepBox(
  path: THREE.Curve<THREE.Vector3>, width: number, height: number, steps: number, closed = true
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const t = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), p = new THREE.Vector3();
  // Corners of the section in (right, up) and the normal of each face
  const corners: [number, number][] = [[-width / 2, height / 2], [width / 2, height / 2], [width / 2, -height / 2], [-width / 2, -height / 2]];
  const faceNormals: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  for (let face = 0; face < 4; face++) {
    const a = corners[face], b = corners[(face + 1) % 4], n = faceNormals[face];
    const base = positions.length / 3;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const at = closed ? u % 1 : Math.min(u, 1);
      path.getPointAt(at, p);
      path.getTangentAt(at, t);
      right.crossVectors(t, UP).normalize();
      up.crossVectors(right, t).normalize();
      for (const c of [a, b]) {
        positions.push(p.x + right.x * c[0] + up.x * c[1], p.y + right.y * c[0] + up.y * c[1], p.z + right.z * c[0] + up.z * c[1]);
        normals.push(right.x * n[0] + up.x * n[1], right.y * n[0] + up.y * n[1], right.z * n[0] + up.z * n[1]);
      }
      if (i < steps) {
        const k = base + i * 2;
        indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(0), 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * A square ribbed tower like the Spire-Turm, in stucco: drums in `wall`, a
 * pale rib on each. Returns the top height.
 */
export function ribbedTower(
  batch: StaticGeometryBatcher, wall: number, x: number, z: number, y0: number, height: number, radius: number, taper = 0.25
): number {
  const body = stucco(wall), rib = stucco(roofTone(wall, 0.55));
  // Few, slim ribs: closer ones read as brick courses from the game camera
  const floors = Math.max(2, Math.round(height / 0.24));
  const fh = height / floors;
  for (let i = 0; i < floors; i++) {
    const r = radius * (1 - taper * (i / floors));
    const y = y0 + i * fh;
    batch.add(body, new THREE.BoxGeometry(r * 2, fh * 0.9, r * 2), { pos: [x, y + fh * 0.45, z] });
    batch.add(rib, new THREE.BoxGeometry(r * 2.18, fh * 0.1, r * 2.18), { pos: [x, y + fh * 0.95, z] });
  }
  return y0 + height;
}

/** A house-like plinth: wall-coloured slab on a cream base band. */
export function plinth(batch: StaticGeometryBatcher, style: BuiltStyle, w: number, d: number, h: number): void {
  box(batch, stucco(CREAM), [w, 0.04, d], [0, 0.02, 0]);
  box(batch, stucco(roofTone(style.wall, 0.25)), [w - 0.06, h - 0.04, d - 0.06], [0, 0.04 + (h - 0.04) / 2, 0]);
  box(batch, stucco(CREAM), [w - 0.02, 0.02, d - 0.02], [0, h + 0.01, 0]);
}

/** A plain square stucco pillar with a cream foot and capital. */
export function pillar(batch: StaticGeometryBatcher, wall: number, x: number, z: number, y0: number, y1: number, size: number): void {
  const cream = stucco(CREAM);
  box(batch, cream, [size * 1.7, 0.035, size * 1.7], [x, y0 + 0.0175, z]);
  box(batch, stucco(wall), [size, y1 - y0 - 0.06, size], [x, (y0 + 0.035 + y1 - 0.025) / 2, z]);
  box(batch, cream, [size * 1.6, 0.025, size * 1.6], [x, y1 - 0.0125, z]);
}

export function disc(batch: StaticGeometryBatcher, mat: THREE.Material, radius: number, h: number, y: number, sides = 48): void {
  batch.add(mat, new THREE.CylinderGeometry(radius, radius, h, sides), { pos: [0, y, 0] });
}

/**
 * A striped canopy cone like the shop awnings: `stripes` segments alternating
 * between two stucco tones, open at the bottom, from radius `r` at `y` up to
 * `rTop` at `y + h`.
 */
export function stripedCone(
  batch: StaticGeometryBatcher, a: THREE.Material, b: THREE.Material, r: number, rTop: number, h: number, y: number, stripes = 12,
  x = 0, z = 0
): void {
  const step = Math.PI * 2 / stripes;
  for (let i = 0; i < stripes; i++) {
    batch.add(i % 2 ? b : a, new THREE.CylinderGeometry(rTop, r, h, 4, 1, true, i * step, step), { pos: [x, y + h / 2, z] });
  }
  // Undersides: the cone is open, so a flat cream ceiling closes it from below
  batch.add(stucco(CREAM), new THREE.CircleGeometry(r * 0.98, 48), { pos: [x, y + 0.004, z], rot: [Math.PI / 2, 0, 0] });
}

/** A scalloped valance band under a canopy rim: small half-discs alternating two tones. */
export function valance(
  batch: StaticGeometryBatcher, a: THREE.Material, b: THREE.Material, r: number, y: number, count: number, size: number
): void {
  for (let i = 0; i < count; i++) {
    const ang = (i + 0.5) * Math.PI * 2 / count;
    const geo = new THREE.CircleGeometry(size, 10, 0, Math.PI);
    geo.rotateZ(Math.PI);
    batch.add(i % 2 ? b : a, geo, {
      pos: [Math.cos(ang) * r, y, Math.sin(ang) * r], rot: [0, -ang + Math.PI / 2, 0]
    });
  }
}

/** Matte ivory with a faint mother-of-pearl play of colour, for the pearl ring. */
export function nacreMaterial(color: number): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color, roughness: 0.55, iridescence: 0.75, iridescenceIOR: 1.35, iridescenceThicknessRange: [200, 520],
    sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xf4dcef)
  });
}

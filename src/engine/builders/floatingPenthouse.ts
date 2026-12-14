import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { TERRACE_STEP } from '../../state/worldState';
import { StaticGeometryBatcher, elsewhereMaterial, orbMaterial, pastelMaterial, sharedLampMaterial } from './buildingBuilders';
import { poolTileMaterial } from './liminalBuilders';
import { PEARL, calmGlow, satin } from './surreal/mysticKit';
import { moonBrass, stationGlazing } from './stationArchitecture';

// ---------------------------------------------------------------------------
// Surreal-Test penthouse on a Wohnmodul: a flat that seems to float. A thin
// pearl roof with soft free corners rests on a dark shadow joint above slightly
// recessed glass. Joined units form one flat: the core runs as a band of equal
// depth through every unit, so the roof edge continues across tiles and around
// corners. Only the lead unit of a joined group (AdjacencyResolver) furnishes
// it: sofa and reading lamp behind one clear pane, the glass turning one
// corner, an inhabited loggia, a sunken pool with a hovering pearl, a built-in
// bench and the one flush skylight of the shared roof.
// ---------------------------------------------------------------------------

export type PenthousePane = (w: number, h: number, x: number, y: number, z: number, yaw?: number, pitch?: number) => void;

/** Grid sides in resolver order: N, E, S, W. */
const SIDES = [
  { dx: 0, dz: -1, angle: Math.PI },
  { dx: 1, dz: 0, angle: Math.PI / 2 },
  { dx: 0, dz: 1, angle: 0 },
  { dx: -1, dz: 0, angle: -Math.PI / 2 }
] as const;
/** Plan directions in the (u, v) frame: -v (back), +u, +v (front), -u. */
const DIRS: readonly [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const DECK_EDGE = 0.448;
const DECK_TOP = 0.03;
/** The living band: back line and glass front, equal in every unit and on both axes. */
const BAND_BACK = -0.4, BAND_FRONT = 0.04;
const FREE_END = 0.36;
const ROOF_OVER = 0.045, LOGGIA = 0.13;
const ROOF_RADIUS = 0.075, JOINT_RADIUS = 0.05;
const CORNER_GLASS = 0.06;
const EPS = 0.004;

type Rect = [number, number, number, number]; // u0, u1, v0, v1
type Piece = { r: Rect; origin: 'H' | 'V' };
type Segment = { d: number; c: number; a0: number; a1: number; origin: 'H' | 'V' };

export interface FloatingPenthouseOptions {
  host: THREE.Group;
  seed: number;
  level: number;
  ctx: AdjacencyContext;
  pane: PenthousePane;
  /** World side of the terrace for a unit that joins nothing. */
  front: number;
  joinedAt: (side: number, storey: number) => boolean;
  openAt: (side: number) => boolean;
  wall: THREE.Material;
  wallTone: number;
  sofa: THREE.Material;
  deck: THREE.Material;
  frame: THREE.Material;
}

/** Splits H and V into non-overlapping pieces; V's across range lies inside H's. */
function pieces(h: Rect | null, v: Rect | null): Piece[] {
  const out: Piece[] = [];
  if (h) out.push({ r: h, origin: 'H' });
  if (v && !h) out.push({ r: v, origin: 'V' });
  if (v && h) {
    if (v[2] < h[2] - 1e-6) out.push({ r: [v[0], v[1], v[2], h[2]], origin: 'V' });
    if (v[3] > h[3] + 1e-6) out.push({ r: [v[0], v[1], h[3], v[3]], origin: 'V' });
  }
  return out;
}

/** Inside test for a set of pieces; joined borders count as inside (the neighbour continues). */
function region(parts: Piece[], joined: boolean[]) {
  const rects = parts.map(p => p.r);
  for (const [u0, u1, v0, v1] of parts.map(p => p.r)) {
    if (joined[1] && u1 >= 0.5 - 1e-6) rects.push([0.5, 0.7, v0, v1]);
    if (joined[3] && u0 <= -0.5 + 1e-6) rects.push([-0.7, -0.5, v0, v1]);
    if (joined[2] && v1 >= 0.5 - 1e-6) rects.push([u0, u1, 0.5, 0.7]);
    if (joined[0] && v0 <= -0.5 + 1e-6) rects.push([u0, u1, -0.7, -0.5]);
  }
  const inside = (u: number, v: number) => rects.some(([u0, u1, v0, v1]) => u > u0 && u < u1 && v > v0 && v < v1);
  const convex = (u: number, v: number) =>
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].filter(([a, b]) => inside(u + a * EPS, v + b * EPS)).length === 1;
  return { inside, convex };
}

export function buildFloatingPenthouse(o: FloatingPenthouseOptions): void {
  const { host, seed, level, ctx, pane, joinedAt, wall, sofa, deck, frame } = o;
  const step = TERRACE_STEP;
  const batch = new StaticGeometryBatcher();
  const pearl = satin(PEARL);
  const joint = pastelMaterial(0x5e5562);
  // Muted roof field, so the pearl rim reads as the edge of a thin plate
  const roofTone = pastelMaterial(new THREE.Color(o.wallTone).lerp(new THREE.Color(0xc9bfc2), 0.62).getHex());
  const lead = Boolean(ctx.penthouseLead);

  // Joined units share the grid frame (terraces face south and east), so their
  // bands line up. A unit on its own turns its frame to its placed front.
  const joinedAny = [0, 1, 2, 3].some(i => joinedAt(i, 0));
  const f = SIDES[joinedAny ? 2 : o.front];
  const P = (u: number, v: number): [number, number] => [f.dx * v + f.dz * u, f.dz * v + f.dx * u];
  const sideOf = (d: number) => {
    const [x, z] = P(...DIRS[d]);
    return SIDES.findIndex(s => s.dx === Math.round(x) && s.dz === Math.round(z));
  };
  const yawOf = (d: number) => {
    const [x, z] = P(...DIRS[d]);
    return Math.atan2(x, z);
  };
  const jointsAt = (k: number) => [0, 1, 2, 3].map(d => joinedAt(sideOf(d), k));
  const J = jointsAt(0);
  const deckEdge = [0, 1, 2, 3].map(d => (J[d] ? 0.5 : DECK_EDGE));

  // Living band: H runs along u, V along v; a corner unit has both.
  const hasV = J[0] || J[2];
  const hasH = J[1] || J[3] || !hasV;
  const H: Rect | null = hasH ? [J[3] ? -0.5 : hasV ? BAND_BACK : -FREE_END, J[1] ? 0.5 : hasV ? BAND_FRONT : FREE_END, BAND_BACK, BAND_FRONT] : null;
  const V: Rect | null = hasV ? [BAND_BACK, BAND_FRONT, J[0] ? -0.5 : hasH ? BAND_BACK : -FREE_END, J[2] ? 0.5 : hasH ? BAND_FRONT : FREE_END] : null;
  const isFront = (d: number) => (d === 2 && hasH) || (d === 1 && hasV);
  const grow = (r: Rect | null, by: (d: number) => number): Rect | null => {
    if (!r) return null;
    const [u0, u1, v0, v1] = r;
    const keep = (d: number, edge: number) => J[d] && Math.abs(edge) >= 0.5 - 1e-6;
    return [
      keep(3, u0) ? u0 : u0 - by(3), keep(1, u1) ? u1 : u1 + by(1),
      keep(0, v0) ? v0 : v0 - by(0), keep(2, v1) ? v1 : v1 + by(2)
    ];
  };
  const core = pieces(H, V);

  // --- Emission helpers in plan coordinates ---
  const worldRect = ([u0, u1, v0, v1]: Rect) => {
    const [ax, az] = P(u0, v0), [bx, bz] = P(u1, v1);
    return [Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz)] as const;
  };
  const boxUV = (material: THREE.Material, r: Rect, y0: number, y1: number) => {
    const [x0, x1, z0, z1] = worldRect(r);
    batch.add(material, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), { pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });
  };
  /** A slab over pieces, rounding the convex corners of their union. */
  const slab = (material: THREE.Material, parts: Piece[], joined: boolean[], y0: number, y1: number, radius: number) => {
    const { convex } = region(parts, joined);
    for (const { r } of parts) {
      const [x0, x1, z0, z1] = worldRect(r);
      const limit = Math.min(radius, (x1 - x0) / 2 - 0.001, (z1 - z0) / 2 - 0.001);
      const rad = (x: number, z: number) => (convex(...P(x, z)) ? limit : 0); // P is its own inverse
      const r00 = rad(x0, z0), r10 = rad(x1, z0), r11 = rad(x1, z1), r01 = rad(x0, z1);
      const s = new THREE.Shape(); // shape y = -world z
      s.moveTo(x0 + r00, -z0);
      s.lineTo(x1 - r10, -z0);
      if (r10) s.quadraticCurveTo(x1, -z0, x1, -z0 - r10);
      s.lineTo(x1, -z1 + r11);
      if (r11) s.quadraticCurveTo(x1, -z1, x1 - r11, -z1);
      s.lineTo(x0 + r01, -z1);
      if (r01) s.quadraticCurveTo(x0, -z1, x0, -z1 + r01);
      s.lineTo(x0, -z0 - r00);
      if (r00) s.quadraticCurveTo(x0, -z0, x0 + r00, -z0);
      batch.add(material, new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 6 })
        .rotateX(-Math.PI / 2), { pos: [0, y0, 0] });
    }
  };
  const paneAt = (w: number, h: number, u: number, y: number, v: number, d: number) => {
    const [x, z] = P(u, v);
    pane(w, h, x, y, z, yawOf(d));
  };
  const at = (d: number, c: number, a: number): [number, number] => (d % 2 === 0 ? [a, c] : [c, a]);

  /** Exposed walls of the core at storey k, merged into runs. */
  const boundary = (joined: boolean[]): Segment[] => {
    const { inside } = region(core, joined);
    const cutsU = [...new Set(core.flatMap(p => [p.r[0], p.r[1]]))].sort((a, b) => a - b);
    const cutsV = [...new Set(core.flatMap(p => [p.r[2], p.r[3]]))].sort((a, b) => a - b);
    const out: Segment[] = [];
    for (const { r, origin } of core) {
      for (let d = 0; d < 4; d++) {
        const c = [r[2], r[1], r[3], r[0]][d];
        const [a0, a1] = d % 2 === 0 ? [r[0], r[1]] : [r[2], r[3]];
        const cuts = [a0, ...(d % 2 === 0 ? cutsU : cutsV).filter(t => t > a0 && t < a1), a1];
        for (let i = 0; i + 1 < cuts.length; i++) {
          const [u, v] = at(d, c, (cuts[i] + cuts[i + 1]) / 2);
          if (inside(u + DIRS[d][0] * EPS, v + DIRS[d][1] * EPS)) continue;
          const last = out[out.length - 1];
          if (last && last.d === d && last.c === c && Math.abs(last.a1 - cuts[i]) < 1e-6) last.a1 = cuts[i + 1];
          else out.push({ d, c, a0: cuts[i], a1: cuts[i + 1], origin });
        }
      }
    }
    return out;
  };
  const sameRun = (a: Segment, b: Segment) => a.d === b.d && Math.abs(a.c - b.c) < 1e-6 &&
    Math.abs(a.a0 - b.a0) < 1e-6 && Math.abs(a.a1 - b.a1) < 1e-6;
  const solid = (d: number) => (d === 0 && hasH) || (d === 3 && hasV);

  // --- The lead's living room: where the clear pane, sofa, loggia and pool go ---
  const mainFront = hasH ? 2 : 1;
  const ao = (a: number, out: number): [number, number] => (mainFront === 2 ? [a, out] : [out, a]);
  const rectAO = (a0: number, a1: number, o0: number, o1: number): Rect =>
    mainFront === 2 ? [a0, a1, o0, o1] : [o0, o1, a0, a1];
  const frontRun = boundary(J).filter(s => s.d === mainFront && s.origin === (hasH ? 'H' : 'V'))
    .sort((a, b) => (b.a1 - b.a0) - (a.a1 - a.a0))[0];
  const living = lead && frontRun ? (() => {
    const a0 = Math.max(frontRun.a0, -0.4), a1 = Math.min(frontRun.a1, 0.4);
    const len = a1 - a0;
    const reach = Math.min(0.2, len * 0.3);
    return { a0, a1, window: a0 + reach, pool: a1 - reach, width: Math.min(0.26, len * 0.45) };
  })() : undefined;

  // --- Storeys: recessed glass, back wall, shadow joint and a thin pearl plate ---
  const clearPanes: THREE.Mesh[] = [];
  for (let k = 0; k < level; k++) {
    const top = k === level - 1;
    const y0 = k * step + (k === 0 ? DECK_TOP : 0);
    const ceiling = (k + 1) * step;
    const yGlass = ceiling - (top ? 0.042 : 0.032);
    const h = yGlass - y0, yc = (y0 + yGlass) / 2;
    const joined = jointsAt(k);
    const runs = boundary(joined);
    const { convex } = region(core, joined);

    // Glass meets glass at these corners; the lead turns the glass round one of them.
    const ends = (s: Segment) => [at(s.d, s.c, s.a0), at(s.d, s.c, s.a1)];
    const glassRuns = runs.filter(s => !solid(s.d));
    const corners: { u: number; v: number; even: Segment; odd: Segment }[] = [];
    for (const even of glassRuns.filter(s => s.d % 2 === 0)) {
      for (const odd of glassRuns.filter(s => s.d % 2 === 1)) {
        for (const [u, v] of ends(even)) {
          if (ends(odd).some(([p, q]) => Math.abs(p - u) < 1e-6 && Math.abs(q - v) < 1e-6) && convex(u, v)) {
            corners.push({ u, v, even, odd });
          }
        }
      }
    }
    const turn = lead ? corners.sort((a, b) => (b.u + b.v) - (a.u + a.v))[0] : undefined;
    for (const corner of corners) {
      if (corner === turn) continue;
      boxUV(frame, [corner.u - 0.011, corner.u + 0.011, corner.v - 0.011, corner.v + 0.011], y0, yGlass);
    }

    for (const s of runs) {
      if (solid(s.d)) {
        const t = s.c - 0.035 * (DIRS[s.d][0] + DIRS[s.d][1]);
        const [u0, v0] = at(s.d, Math.min(s.c, t), s.a0), [u1, v1] = at(s.d, Math.max(s.c, t), s.a1);
        boxUV(wall, [Math.min(u0, u1), Math.max(u0, u1), Math.min(v0, v1), Math.max(v0, v1)], y0, yGlass);
        continue;
      }
      let a0 = s.a0, a1 = s.a1;
      if (turn && (s === turn.even || s === turn.odd)) {
        const along = s === turn.even ? turn.u : turn.v;
        if (Math.abs(a1 - along) < 1e-6) a1 -= CORNER_GLASS;
        else a0 += CORNER_GLASS;
      }
      // The clear pane in front of the sofa
      const clear = k === 0 && living && frontRun && sameRun(s, frontRun)
        ? [Math.max(a0, living.window - living.width / 2), Math.min(a1, living.window + living.width / 2)] : undefined;
      const spans = clear ? [[a0, clear[0]], [clear[1], a1]] : [[a0, a1]];
      for (const [b0, b1] of spans) {
        if (b1 - b0 < 0.01) continue;
        const [u, v] = at(s.d, s.c, (b0 + b1) / 2);
        paneAt(b1 - b0, h, u, yc, v, s.d);
        const count = Math.floor((b1 - b0) / 0.3);
        for (let i = 1; i <= count; i++) {
          const [mu, mv] = at(s.d, s.c, b0 + (b1 - b0) * i / (count + 1));
          boxUV(frame, [mu - 0.006, mu + 0.006, mv - 0.006, mv + 0.006], y0, yGlass);
        }
      }
      if (clear) {
        const [u, v] = at(s.d, s.c, (clear[0] + clear[1]) / 2);
        const [x, z] = P(u, v);
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(clear[1] - clear[0], h), stationGlazing(false));
        glass.position.set(x, yc, z);
        glass.rotation.y = yawOf(s.d);
        glass.userData.noAO = true;
        clearPanes.push(glass);
        for (const edge of clear) {
          const [mu, mv] = at(s.d, s.c, edge);
          boxUV(frame, [mu - 0.007, mu + 0.007, mv - 0.007, mv + 0.007], y0, yGlass);
        }
      }
      // Slim sill
      const [su0, sv0] = at(s.d, s.c - 0.008, a0), [su1, sv1] = at(s.d, s.c + 0.008, a1);
      boxUV(frame, [Math.min(su0, su1), Math.max(su0, su1), Math.min(sv0, sv1), Math.max(sv0, sv1)], y0, y0 + 0.01);
    }

    // Glass running round the corner: a quarter circle in three facets
    if (turn) {
      const su = DIRS[turn.odd.d][0], sv = DIRS[turn.even.d][1];
      const cu = turn.u - CORNER_GLASS * su, cv = turn.v - CORNER_GLASS * sv;
      const facets = 3, slice = Math.PI / 2 / facets;
      for (let i = 0; i < facets; i++) {
        const t = (i + 0.5) * slice;
        const nu = su * Math.sin(t), nv = sv * Math.cos(t);
        const dist = CORNER_GLASS * Math.cos(slice / 2);
        const [x, z] = P(cu + nu * dist, cv + nv * dist);
        const [nx, nz] = P(nu, nv);
        pane(2 * CORNER_GLASS * Math.sin(slice / 2) + 0.002, h, x, yc, z, Math.atan2(nx, nz));
      }
    }

    // Shadow joint, then the pearl plate; the top one reaches out over the loggia
    slab(joint, pieces(grow(H, () => 0.012), grow(V, () => 0.012)), joined, yGlass, ceiling - (top ? 0.022 : 0.016), JOINT_RADIUS);
    if (top) {
      const reach = (d: number) => (isFront(d) ? LOGGIA : ROOF_OVER);
      const plate = (inset: number) => pieces(grow(H, d => reach(d) - inset), grow(V, d => reach(d) - inset));
      slab(pearl, plate(0), joined, ceiling - 0.022, ceiling - 0.004, ROOF_RADIUS);
      slab(roofTone, plate(0.018), joined, ceiling - 0.004, ceiling - 0.002, ROOF_RADIUS - 0.018);
    } else {
      slab(pearl, pieces(grow(H, () => 0.02), grow(V, () => 0.02)), joined, ceiling - 0.016, ceiling, JOINT_RADIUS);
    }
  }
  for (const glass of clearPanes) host.add(glass);

  // --- Deck, with a hole for the lead's sunken pool ---
  const roofY = level * step;
  const pool: Rect | undefined = living ? rectAO(living.pool - 0.12, living.pool + 0.12, BAND_FRONT + LOGGIA + 0.025, BAND_FRONT + LOGGIA + 0.165) : undefined;
  {
    const dx0 = -deckEdge[3], dx1 = deckEdge[1], dz0 = -deckEdge[0], dz1 = deckEdge[2];
    // Deck edges are in plan frame; for a lone unit map them to the world.
    const [wx0, wx1, wz0, wz1] = worldRect([dx0, dx1, dz0, dz1]);
    const tiles: [number, number, number, number][] = [];
    if (pool) {
      const [px0, px1, pz0, pz1] = worldRect(pool);
      tiles.push([wx0, wx1, wz0, pz0], [wx0, wx1, pz1, wz1], [wx0, px0, pz0, pz1], [px1, wx1, pz0, pz1]);
    } else tiles.push([wx0, wx1, wz0, wz1]);
    for (const [x0, x1, z0, z1] of tiles) {
      if (x1 - x0 < 1e-4 || z1 - z0 < 1e-4) continue;
      batch.add(deck, new THREE.BoxGeometry(x1 - x0, 0.022, z1 - z0), { pos: [(x0 + x1) / 2, DECK_TOP - 0.011, (z0 + z1) / 2] });
    }
  }

  if (living && pool) {
    const y0 = DECK_TOP;
    // Sofa just behind the clear pane, facing out, with one reading lamp. A
    // warm rug in front of it keeps the corner lit when seen from above.
    const sa = living.window;
    const so = BAND_FRONT - 0.2; // back of the sofa, towards the room
    const sofaBox = (a0: number, a1: number, o0: number, o1: number, h0: number, h1: number) =>
      boxUV(sofa, rectAO(a0, a1, so + o0, so + o1), y0 + h0, y0 + h1);
    sofaBox(sa - 0.11, sa + 0.11, 0.025, 0.115, 0, 0.048);
    sofaBox(sa - 0.11, sa + 0.11, 0, 0.03, 0, 0.105);
    for (const side of [-1, 1]) sofaBox(sa + side * 0.11 - 0.013, sa + side * 0.11 + 0.013, 0, 0.115, 0, 0.07);
    slab(calmGlow(0xf0b089), [{ r: rectAO(sa - 0.12, sa + 0.12, so + 0.125, BAND_FRONT - 0.012), origin: 'H' }],
      [false, false, false, false], y0, y0 + 0.003, 0.02);
    {
      const [u, v] = ao(sa + 0.16, so + 0.03);
      const [x, z] = P(u, v);
      batch.add(moonBrass(), new THREE.CylinderGeometry(0.005, 0.005, 0.24, 6), { pos: [x, y0 + 0.12, z] });
      batch.add(moonBrass(), new THREE.CylinderGeometry(0.026, 0.026, 0.006, 12), { pos: [x, y0 + 0.003, z] });
      batch.add(sharedLampMaterial, new THREE.CylinderGeometry(0.024, 0.034, 0.048, 14), { pos: [x, y0 + 0.255, z] });
    }

    // Loggia under the canopy: a lounge chair and a side table facing the pool
    const pa = living.pool;
    const lo = BAND_FRONT + 0.075;
    boxUV(pearl, rectAO(pa - 0.05, pa + 0.05, lo - 0.055, lo + 0.065), y0, y0 + 0.028);
    boxUV(sofa, rectAO(pa - 0.045, pa + 0.045, lo - 0.035, lo + 0.06), y0 + 0.028, y0 + 0.04);
    boxUV(sofa, rectAO(pa - 0.045, pa + 0.045, lo - 0.06, lo - 0.035), y0 + 0.028, y0 + 0.09);
    {
      const [u, v] = ao(pa + 0.1, lo);
      const [x, z] = P(u, v);
      batch.add(pearl, new THREE.CylinderGeometry(0.03, 0.026, 0.05, 16), { pos: [x, y0 + 0.025, z] });
    }

    // Sunken pool: tiled liner, flush pearl coping, dream water and a hovering pearl
    const tile = poolTileMaterial();
    const [p0, p1, q0, q1] = pool;
    boxUV(tile, pool, 0.004, 0.01);
    boxUV(tile, [p0, p0 + 0.006, q0, q1], 0.01, DECK_TOP);
    boxUV(tile, [p1 - 0.006, p1, q0, q1], 0.01, DECK_TOP);
    boxUV(tile, [p0, p1, q0, q0 + 0.006], 0.01, DECK_TOP);
    boxUV(tile, [p0, p1, q1 - 0.006, q1], 0.01, DECK_TOP);
    const c = 0.012;
    boxUV(pearl, [p0 - c, p1 + c, q0 - c, q0], DECK_TOP, DECK_TOP + 0.004);
    boxUV(pearl, [p0 - c, p1 + c, q1, q1 + c], DECK_TOP, DECK_TOP + 0.004);
    boxUV(pearl, [p0 - c, p0, q0, q1], DECK_TOP, DECK_TOP + 0.004);
    boxUV(pearl, [p1, p1 + c, q0, q1], DECK_TOP, DECK_TOP + 0.004);
    {
      const [x0, x1, z0, z1] = worldRect(pool);
      const water = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.012, z1 - z0 - 0.012), elsewhereMaterial(seed % 3));
      water.rotation.x = -Math.PI / 2;
      water.position.set((x0 + x1) / 2, DECK_TOP - 0.008, (z0 + z1) / 2);
      water.userData.waterSurface = true;
      water.userData.noAO = true;
      host.add(water);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.034, 16, 12), orbMaterial(0xffbb95));
      orb.position.set((x0 + x1) / 2, DECK_TOP + 0.14, (z0 + z1) / 2);
      orb.userData.isFloatingOrb = true;
      orb.userData.orbPhase = (seed % 628) / 100;
      orb.userData.baseY = orb.position.y;
      host.add(orb);
    }

    // Built-in bench along the terrace edge, beside the pool
    const edge = Math.min(deckEdge[mainFront], DECK_EDGE) - 0.018;
    boxUV(wall, rectAO(living.window - 0.12, living.window + 0.12, edge - 0.058, edge), y0, y0 + 0.045);
    boxUV(sofa, rectAO(living.window - 0.115, living.window + 0.115, edge - 0.054, edge - 0.004), y0 + 0.045, y0 + 0.056);

    // The one flush skylight of the shared roof, warm beneath the opal glass
    const sky = rectAO(living.window - 0.1, living.window + 0.1, -0.24, -0.12);
    slab(pearl, [{ r: [sky[0] - 0.012, sky[1] + 0.012, sky[2] - 0.012, sky[3] + 0.012], origin: 'H' }], [false, false, false, false],
      roofY - 0.002, roofY + 0.001, 0.03);
    slab(calmGlow(0xffd2a6), [{ r: sky, origin: 'H' }], [false, false, false, false], roofY + 0.001, roofY + 0.0025, 0.02);
    const [x0, x1, z0, z1] = worldRect(sky);
    pane(x1 - x0, z1 - z0, (x0 + x1) / 2, roofY + 0.0035, (z0 + z1) / 2, 0, -Math.PI / 2);
  } else if (!lead && seed % 2 === 0 && hasH) {
    // A plant keeps a quiet unit lived-in
    const [u, v] = [(H![0] + H![1]) / 2 + (seed % 4 ? 0.15 : -0.15), BAND_BACK + 0.1];
    const [x, z] = P(u, v);
    batch.add(pastelMaterial(0xa16a52), new THREE.CylinderGeometry(0.035, 0.028, 0.055, 10), { pos: [x, DECK_TOP + 0.0275, z] });
    batch.add(pastelMaterial(0x659675), new THREE.SphereGeometry(0.05, 10, 8), { pos: [x, DECK_TOP + 0.1, z], scale: [1, 1.5, 1] });
  }

  // Glass balustrade with a pearl rail along every open deck edge
  const worldEdge = [0, 1, 2, 3].map(i => (joinedAt(i, 0) ? 0.5 : DECK_EDGE));
  for (let i = 0; i < 4; i++) {
    if (!o.openAt(i)) continue;
    const { dx, angle } = SIDES[i];
    const dz = SIDES[i].dz;
    const len = dx ? worldEdge[0] + worldEdge[2] : worldEdge[1] + worldEdge[3];
    const mid = dx ? (worldEdge[2] - worldEdge[0]) / 2 : (worldEdge[1] - worldEdge[3]) / 2;
    const e = worldEdge[i] - 0.012;
    const spot = (t: number, y: number): [number, number, number] => (dx ? [dx * e, y, mid + t] : [mid + t, y, dz * e]);
    pane(len - 0.02, 0.1, ...spot(0, DECK_TOP + 0.06), angle);
    batch.add(pearl, dx ? new THREE.BoxGeometry(0.02, 0.014, len) : new THREE.BoxGeometry(len, 0.014, 0.02), { pos: spot(0, DECK_TOP + 0.117) });
    for (const t of [-0.5, 0.5]) {
      batch.add(frame, new THREE.BoxGeometry(0.012, 0.11, 0.012), { pos: spot(t * (len - 0.02), DECK_TOP + 0.055) });
    }
  }

  batch.flushInto(host);
}

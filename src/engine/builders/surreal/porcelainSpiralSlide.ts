import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { withCloudShadow } from '../../shaders/cloudShadow';
import { withMaterialShimmer } from '../../shaders/materialShimmer';
import { StaticGeometryBatcher, pastelMaterial, shadeLiftedPastel, sharedWindowMaterial } from '../buildingBuilders';
import { poolTileMaterial } from '../liminalBuilders';
import { moonPalette } from '../moonHouse';
import { POOL_WATER_Y, addSplash, poolBasinWaterMaterial } from '../poolBuilders';
import { moonBrass, stationRose } from '../stationArchitecture';
import { CREAM, UP, nacreMaterial } from './builtKit';
import { calmGlow, satin } from './mysticKit';

/*
 * "Porzellanschnecke": an extra design (Bauform `porcelain`) of the Spiralrutsche
 * (`park_spiral_slide`, 2×3, Schwimmbad). The original stays as `classic`.
 *
 * From afar: a soft, rounded stucco tower in a light Mondhaus colour with a
 * small opal dome on four slim porcelain columns. A broad half-open porcelain
 * tube in the house's roof colour winds around it in one and a half even turns and
 * runs out straight into a round, pale turquoise basin with a mother-of-pearl rim.
 *
 * Up close: the inside of the tube is mother-of-pearl, short porcelain arms
 * carry it from the tower, slit windows climb the tower like its stair, a door
 * with a rose-gold arch at its foot, and one round window near the top with a
 * calm glowing pearl (the only moon detail). At dusk the pearl, the lamp under
 * the dome, the stair windows and two small lamps at the basin glow.
 *
 * The slide is drawn with one stroke, like the Mondspirale: its plan is built
 * from curvature along the arc length (short straight, clothoid, circle,
 * clothoid, straight), so the radius never jumps, and the height is laid over
 * it separately with eased ends: level at the platform, an even descent, and
 * level again over the water. The tube is banked gently in the turns.
 */

type Point = [number, number, number];

interface SlidePalette {
  name: string;
  /** The tube's porcelain glaze: the roof colour drawn a little towards the wall colour. */
  shell: number;
  /** Tower walls and roof slab: the Mondhaus roof colour (a touch lighter), the main colour. */
  tower: number;
  /** Door, plinth band and lamp posts: the Mondhaus wall colour (never the dark door accent). */
  deep: number;
  /** Mother-of-pearl glaze on the tube's outside too. */
  nacre?: boolean;
}

/** The Mondhaus palettes without "Mitternacht" (too dark for the pool), then Perlmutt. */
const LIGHT_MOON = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const PEARL_SLIDE: SlidePalette = { name: 'Perlmutt', shell: 0xf0d4df, tower: 0xf8efe8, deep: 0xd8c6e6, nacre: true };
export const PORCELAIN_SLIDE_VARIANTS = LIGHT_MOON.length + 1;

/** Colour by seed: eleven light Mondhaus palettes, then Perlmutt. A click on a built slide moves on by one. */
export function porcelainSlidePalette(seed: number): SlidePalette {
  const count = PORCELAIN_SLIDE_VARIANTS;
  const i = ((Math.trunc(seed) % count) + count) % count;
  if (i === LIGHT_MOON.length) return PEARL_SLIDE;
  const p = moonPalette(LIGHT_MOON[i]);
  const shell = new THREE.Color(p.roof).lerp(new THREE.Color(p.wall), 0.35).getHex();
  const tower = new THREE.Color(p.roof).lerp(new THREE.Color(CREAM), 0.3).getHex();
  return { name: p.name, shell, tower, deep: p.wall };
}

const PORCELAIN = 0xfbf3ea;
const PEARL_INSIDE = 0xfbf1ee;
const WARM_GLOW = 0xffdcb6;
/** One faint own light for every mother-of-pearl part: pale in the shade, and one shader for all of them. */
const NACRE_GLOW = 0.2;

const nacreCache = new Map<string, THREE.MeshPhysicalMaterial>();
/**
 * Mother-of-pearl with cloud shadows and the ceramic shimmer, made once per
 * colour; `inner` adds a faint own light so the inside of the tube stays pale in its shade.
 */
function nacre(color: number, inner = 0): THREE.MeshPhysicalMaterial {
  const key = `${color}/${inner}`;
  let material = nacreCache.get(key);
  if (!material) {
    const base = nacreMaterial(color);
    if (inner) {
      base.emissive = new THREE.Color(color);
      base.emissiveIntensity = inner;
    }
    material = withMaterialShimmer(withCloudShadow(base), 'ceramic');
    nacreCache.set(key, material);
  }
  return material;
}

// --- Layout (local, unrotated: x across the 2 fields, z along the 3, south = +z)

/** Tower centre, half width, corner radius and deck height. */
const TX = -0.31, TZ = -0.74, TOWER_HALF = 0.235, TOWER_CORNER = 0.11, DECK_Y = 1.86;
/** Helix radius, number of full turns on the circle. */
const R = 0.55, TURNS = 1.62;
/** Inner radius of the tube, wall thickness, half opening angle (a little more than a half pipe). */
const TUBE_R = 0.1, TUBE_T = 0.022, TUBE_OPEN = 1.86;
/** Banking in the turns, radians. */
const BANK = 0.26;
/** The run-out leans this much from due south towards the west, into the middle of the basin. */
const EXIT_LEAN = 0.2;
/** Basin centre and radii, water height. */
// The basin reaches north under the last part of the run-out, so the tube ends out over the water
const BX = 0.08, BZ = 0.64, BRX = 0.78, BRZ = 0.76, BASIN_WATER = 0.137;
const PLAN_STEP = 0.01, CONTROL_STEP = 0.05;

const smoother = (u: number) => {
  const t = Math.min(1, Math.max(0, u));
  return t * t * t * (t * (6 * t - 15) + 10);
};

/** Eased ramp 0 → 1: the grade rises over the first `e1`, stays even, and eases out over the last `e2`. */
function easedRamp(u: number, e1: number, e2: number): number {
  const t = Math.min(1, Math.max(0, u));
  const total = 1 - (e1 + e2) / 2;
  let f: number;
  if (t < e1) f = t / 2 - e1 / (2 * Math.PI) * Math.sin(Math.PI * t / e1);
  else if (t <= 1 - e2) f = e1 / 2 + (t - e1);
  else {
    const v = 1 - t;
    f = total - (v / 2 - e2 / (2 * Math.PI) * Math.sin(Math.PI * v / e2));
  }
  return f / total;
}

interface PlanSample { x: number; z: number; psi: number; k: number; s: number; seg: number }

/** Right turns only (seen from above), so the curvature is negative. */
function planPieces(runOut: number): { len: number; k: (u: number) => number }[] {
  const k = -1 / R;
  return [
    { len: 0.1, k: () => 0 },
    { len: 0.42, k: u => k * smoother(u) },
    { len: TURNS * 2 * Math.PI * R, k: () => k },
    { len: 0.55, k: u => k * (1 - smoother(u)) },
    { len: runOut, k: () => 0 }
  ];
}

function tracePlan(runOut: number): { samples: PlanSample[]; x: number; z: number; psi: number } {
  const samples: PlanSample[] = [];
  let x = 0, z = 0, psi = 0, s = 0;
  planPieces(runOut).forEach((piece, seg) => {
    const n = Math.max(1, Math.round(piece.len / PLAN_STEP));
    const h = piece.len / n;
    for (let i = 0; i < n; i++) {
      const k = piece.k((i + 0.5) / n);
      samples.push({ x, z, psi, k, s, seg });
      // psi = 0 heads east (+x); a left turn heads north (−z)
      const mid = psi + k * h / 2;
      x += Math.cos(mid) * h;
      z -= Math.sin(mid) * h;
      psi += k * h;
      s += h;
    }
  });
  samples.push({ x, z, psi, k: 0, s, seg: 4 });
  return { samples, x, z, psi };
}

export interface PorcelainSlideTrack {
  path: THREE.CatmullRomCurve3;
  /** Plan samples moved into place, with height and bank. */
  points: (PlanSample & { y: number; bank: number })[];
  /** Plan length. */
  length: number;
}

const trackCache = new Map<boolean, PorcelainSlideTrack>();

/** The slide's centre line (bottom of the tube), the same for every slide of a kind (exported for checks in the browser). */
export function porcelainSlideTrack(intoPool: boolean): PorcelainSlideTrack {
  const cached = trackCache.get(intoPool);
  if (cached) return cached;
  // Turn the plan so the run-out heads south (leaning west), and move the circle onto the tower
  const target = -Math.PI / 2 - EXIT_LEAN;
  const place = (samples: PlanSample[], a: number, dx: number, dz: number) => samples.map(q => ({
    ...q, psi: q.psi + a,
    x: q.x * Math.cos(a) + q.z * Math.sin(a) + dx,
    z: -q.x * Math.sin(a) + q.z * Math.cos(a) + dz
  }));
  const circleCentre = (samples: PlanSample[]) => {
    let cx = 0, cz = 0, n = 0;
    for (const q of samples) {
      if (q.seg !== 2) continue;
      cx += q.x - Math.sin(q.psi) / q.k;
      cz += q.z - Math.cos(q.psi) / q.k;
      n++;
    }
    return [cx / n, cz / n];
  };
  const bare = tracePlan(0);
  const a = target - bare.psi;
  const turned = place(bare.samples, a, 0, 0);
  const [cx, cz] = circleCentre(turned);
  const dx = TX - cx, dz = TZ - cz;
  const end = turned[turned.length - 1];
  // Into the own basin a little before its middle, or over the edge into a pool beyond the south side
  const endZ = intoPool ? 1.78 : BZ + 0.06;
  const runOut = Math.max(0.05, (endZ - (end.z + dz)) / Math.cos(EXIT_LEAN));
  const plan = place(tracePlan(runOut).samples, a, dx, dz);
  const L = plan[plan.length - 1].s;

  const y0 = DECK_Y + 0.012;
  const y1 = intoPool ? POOL_WATER_Y + 0.06 : BASIN_WATER + 0.06;
  const heightAt = (s: number) => y1 + (y0 - y1) * (1 - easedRamp(s / L, 0.08, intoPool ? 0.2 : 0.26));
  const kMax = 1 / R;
  const points = plan.map(q => ({ ...q, y: heightAt(q.s), bank: BANK * Math.abs(q.k) / kMax }));

  const every = Math.round(CONTROL_STEP / PLAN_STEP);
  const controls = points.filter((_, i) => i % every === 0 || i === points.length - 1)
    .map(q => new THREE.Vector3(q.x, q.y, q.z));
  const path = new THREE.CatmullRomCurve3(controls, false, 'centripetal');
  path.arcLengthDivisions = 2000;
  const track = { path, points, length: L };
  trackCache.set(intoPool, track);
  return track;
}

/**
 * The tube as two smooth shells along the path: the glazed outside with its
 * rounded lips and end caps, and the mother-of-pearl inside. Profile in the
 * banked frame (side, up), its lowest point on the path, so riders sit on it.
 */
function tubeGeometries(track: PorcelainSlideTrack): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const { path, points } = track;
  const steps = Math.ceil(path.getLength() / 0.035);
  const ARC = 18, LIP = 5;
  // Profile: [side, up, normal side, normal up]
  const outerProfile: number[][] = [];
  const innerProfile: number[][] = [];
  const ro = TUBE_R + TUBE_T;
  for (let j = 0; j <= ARC; j++) {
    const a = -TUBE_OPEN + 2 * TUBE_OPEN * j / ARC;
    outerProfile.push([ro * Math.sin(a), TUBE_R - ro * Math.cos(a), Math.sin(a), -Math.cos(a)]);
    innerProfile.push([TUBE_R * Math.sin(a), TUBE_R - TUBE_R * Math.cos(a), -Math.sin(a), Math.cos(a)]);
  }
  // Rounded lips on both edges, from the outer to the inner surface
  const lip = (edge: number): number[][] => {
    const a = edge * TUBE_OPEN;
    const mid = TUBE_R + TUBE_T / 2;
    const cs = mid * Math.sin(a), cu = TUBE_R - mid * Math.cos(a);
    const out: number[][] = [];
    for (let j = 0; j <= LIP; j++) {
      const t = edge > 0 ? j / LIP : 1 - j / LIP;
      // From the outer direction over the top of the lip to the inner direction
      const b = a + edge * Math.PI * t;
      const ns = Math.sin(b), nu = -Math.cos(b);
      out.push([cs + ns * TUBE_T / 2, cu + nu * TUBE_T / 2, ns, nu]);
    }
    return out;
  };
  const shell = [...lip(-1), ...outerProfile, ...lip(1)];

  const p = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  const bs = new THREE.Vector3(), bu = new THREE.Vector3();
  const frames: { p: THREE.Vector3; s: THREE.Vector3; u: THREE.Vector3 }[] = [];
  const total = points.length - 1;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    path.getPointAt(u, p);
    path.getTangentAt(u, t);
    side.set(t.z, 0, -t.x).normalize();
    up.crossVectors(t, side).normalize();
    // Bank from the plan (by share of the length: the grade is almost even)
    const q = points[Math.min(total, Math.round(u * total))];
    const bank = q.bank;
    // Right turns: the outside (+side) rises
    bs.copy(side).multiplyScalar(Math.cos(bank)).addScaledVector(up, Math.sin(bank));
    bu.copy(up).multiplyScalar(Math.cos(bank)).addScaledVector(side, -Math.sin(bank));
    frames.push({ p: p.clone(), s: bs.clone(), u: bu.clone() });
  }

  const sweep = (profile: number[][], flip: boolean, caps: boolean): THREE.BufferGeometry => {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
    const cols = profile.length;
    frames.forEach((f, i) => {
      for (let j = 0; j < cols; j++) {
        const [ps, pu, ns, nu] = profile[j];
        pos.push(f.p.x + f.s.x * ps + f.u.x * pu, f.p.y + f.s.y * ps + f.u.y * pu, f.p.z + f.s.z * ps + f.u.z * pu);
        nor.push(f.s.x * ns + f.u.x * nu, f.s.y * ns + f.u.y * nu, f.s.z * ns + f.u.z * nu);
        uv.push(j / (cols - 1), i / steps);
        if (i && j) {
          const a = (i - 1) * cols + j - 1, b = a + 1, c = i * cols + j - 1, d = c + 1;
          if (flip) idx.push(a, b, c, b, d, c);
          else idx.push(a, c, b, b, c, d);
        }
      }
    });
    if (caps) {
      // Flat end caps between the outer and inner surfaces
      for (const [i, dir] of [[0, -1], [steps, 1]] as const) {
        const f = frames[i];
        path.getTangentAt(i / steps, t);
        const base = pos.length / 3;
        for (let j = 0; j <= ARC; j++) {
          for (const prof of [outerProfile[j], innerProfile[j]]) {
            pos.push(f.p.x + f.s.x * prof[0] + f.u.x * prof[1], f.p.y + f.s.y * prof[0] + f.u.y * prof[1], f.p.z + f.s.z * prof[0] + f.u.z * prof[1]);
            nor.push(t.x * dir, t.y * dir, t.z * dir);
            uv.push(j / ARC, i / steps);
          }
          if (j) {
            const a = base + (j - 1) * 2, b = a + 1, c = a + 2, d = a + 3;
            if (dir > 0) idx.push(a, c, b, b, c, d);
            else idx.push(a, b, c, b, d, c);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    // Same layout as the batched parts (non-indexed), so the island batches can take it
    const flat = geo.toNonIndexed();
    geo.dispose();
    return flat;
  };
  return { outer: sweep(shell, true, true), inner: sweep(innerProfile, false, false) };
}

/** A smooth part kept out of the per-building batcher (it would flatten the normals), batched island-wide. */
function addSmooth(root: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material): void {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.batchStatic = true;
  root.add(mesh);
}

function roundedRect(halfW: number, halfD: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-halfW + radius, -halfD);
  s.lineTo(halfW - radius, -halfD);
  s.quadraticCurveTo(halfW, -halfD, halfW, -halfD + radius);
  s.lineTo(halfW, halfD - radius);
  s.quadraticCurveTo(halfW, halfD, halfW - radius, halfD);
  s.lineTo(-halfW + radius, halfD);
  s.quadraticCurveTo(-halfW, halfD, -halfW, halfD - radius);
  s.lineTo(-halfW, -halfD + radius);
  s.quadraticCurveTo(-halfW, -halfD, -halfW + radius, -halfD);
  return s;
}

/** A rounded slab lying in the ground plane, `thick` high, its bottom at y = 0. */
function slab(halfW: number, halfD: number, radius: number, thick: number): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(roundedRect(halfW, halfD, radius), { depth: thick, bevelEnabled: false, curveSegments: 7 })
    .rotateX(-Math.PI / 2);
}

function rod(batch: StaticGeometryBatcher, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1 = r0): void {
  const delta = b.clone().sub(a);
  const rot = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize()));
  batch.add(mat, new THREE.CylinderGeometry(r1, r0, delta.length(), 10), {
    pos: a.clone().lerp(b, 0.5).toArray() as Point, rot: [rot.x, rot.y, rot.z]
  });
}

/** Whether a swimming pool adjoins the local south edge, where the slide then runs out (as the original does). */
function poolAhead(ctx?: AdjacencyContext): boolean {
  return Boolean(ctx?.poolMask && ctx.poolMask & (1 << ((2 + ctx.rotation) % 4)));
}

export function buildPorcelainSpiralSlide(seed: number, _level = 1, ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const palette = porcelainSlidePalette(seed);
  const intoPool = poolAhead(ctx);
  const track = porcelainSlideTrack(intoPool);
  const { path, points } = track;

  const tower = shadeLiftedPastel(palette.tower, palette.nacre ? 0.22 : 0.16), deep = pastelMaterial(palette.deep), cream = pastelMaterial(CREAM);
  const shell = palette.nacre ? nacre(palette.shell, NACRE_GLOW) : satin(palette.shell);
  const porcelain = satin(PORCELAIN), gold = moonBrass(), light = calmGlow(WARM_GLOW);

  // The tube
  const tube = tubeGeometries(track);
  addSmooth(root, tube.outer, shell);
  addSmooth(root, tube.inner, nacre(PEARL_INSIDE, NACRE_GLOW));
  root.userData.slidePath = { object: root, curve: path };

  // The tower: a rounded stucco body on a cream plinth, a cream band under the deck
  const at = (x: number, y: number, z: number): Point => [TX + x, y, TZ + z];
  batch.add(cream, slab(TOWER_HALF + 0.035, TOWER_HALF + 0.035, TOWER_CORNER + 0.03, 0.05), { pos: at(0, 0, 0) });
  batch.add(deep, slab(TOWER_HALF + 0.012, TOWER_HALF + 0.012, TOWER_CORNER + 0.01, 0.07), { pos: at(0, 0.05, 0) });
  batch.add(tower, slab(TOWER_HALF, TOWER_HALF, TOWER_CORNER, DECK_Y - 0.16), { pos: at(0, 0.1, 0) });
  batch.add(cream, slab(TOWER_HALF + 0.03, TOWER_HALF + 0.03, TOWER_CORNER + 0.03, 0.05), { pos: at(0, DECK_Y - 0.06, 0) });
  batch.add(tower, slab(TOWER_HALF + 0.015, TOWER_HALF + 0.015, TOWER_CORNER + 0.015, 0.02), { pos: at(0, DECK_Y - 0.01, 0) });

  // The launch deck reaches out from the tower to the start of the tube
  const start = points[0];
  const out = new THREE.Vector2(start.x - TX, start.z - TZ);
  const reach = out.length();
  const yaw = Math.atan2(-out.y, out.x);
  const deckGeo = slab((reach + 0.02) / 2, 0.15, 0.1, 0.06).translate((reach + 0.02) / 2 - 0.02, 0, 0).rotateY(yaw);
  batch.add(cream, deckGeo, { pos: at(0, DECK_Y - 0.05, 0) });
  // A short rose-gold handrail on each side of the start
  const dir = new THREE.Vector3(out.x, 0, out.y).normalize();
  const across = new THREE.Vector3(-dir.z, 0, dir.x);
  for (const sideSign of [-1, 1]) {
    const a = new THREE.Vector3(TX, DECK_Y + 0.17, TZ).addScaledVector(dir, TOWER_HALF + 0.02).addScaledVector(across, sideSign * 0.13);
    const b = new THREE.Vector3(TX, DECK_Y + 0.17, TZ).addScaledVector(dir, reach - 0.1).addScaledVector(across, sideSign * 0.13);
    rod(batch, gold, a, b, 0.007);
    for (const p of [a, b]) rod(batch, gold, p.clone().setY(DECK_Y), p, 0.007);
  }

  // Four slim porcelain columns carry a small roof slab with the opal dome
  const CANOPY_Y = DECK_Y + 0.4;
  const c = TOWER_HALF - 0.05;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    batch.add(porcelain, new THREE.CylinderGeometry(0.014, 0.019, CANOPY_Y - DECK_Y, 10), { pos: at(sx * c, (DECK_Y + CANOPY_Y) / 2, sz * c) });
    batch.add(gold, new THREE.CylinderGeometry(0.022, 0.017, 0.012, 10), { pos: at(sx * c, CANOPY_Y - 0.006, sz * c) });
  }
  // Rails between the columns, open towards the start of the tube
  const faces: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [fx, fz] of faces) {
    if (fx * dir.x + fz * dir.z > 0.5) continue;
    const a = new THREE.Vector3(TX + fx * c - fz * c, DECK_Y + 0.15, TZ + fz * c - fx * c);
    const b = new THREE.Vector3(TX + fx * c + fz * c, DECK_Y + 0.15, TZ + fz * c + fx * c);
    rod(batch, gold, a, b, 0.006);
  }
  batch.add(tower, slab(TOWER_HALF + 0.05, TOWER_HALF + 0.05, TOWER_CORNER + 0.05, 0.035), { pos: at(0, CANOPY_Y, 0) });
  batch.add(cream, slab(TOWER_HALF + 0.065, TOWER_HALF + 0.065, TOWER_CORNER + 0.06, 0.014), { pos: at(0, CANOPY_Y + 0.035, 0) });
  batch.add(gold, new THREE.CylinderGeometry(0.17, 0.18, 0.024, 32), { pos: at(0, CANOPY_Y + 0.06, 0) });
  batch.add(stationRose(), new THREE.SphereGeometry(0.16, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), {
    pos: at(0, CANOPY_Y + 0.07, 0), scale: [1, 0.62, 1]
  });
  batch.add(light, new THREE.SphereGeometry(0.03, 12, 8), { pos: at(0, CANOPY_Y - 0.04, 0) });

  // West face (towards the paths, the entrance side): the door under a rose-gold arch
  const west = -TOWER_HALF - 0.002;
  const door = new THREE.Shape();
  door.moveTo(-0.075, 0);
  door.lineTo(-0.075, 0.2);
  door.absarc(0, 0.2, 0.075, Math.PI, 0, true);
  door.lineTo(0.075, 0);
  batch.add(deep, new THREE.ShapeGeometry(door, 10), { pos: at(west, 0.1, 0.02), rot: [0, -Math.PI / 2, 0] });
  batch.add(gold, new THREE.TorusGeometry(0.083, 0.009, 5, 16, Math.PI), { pos: at(west - 0.004, 0.3, 0.02), rot: [0, -Math.PI / 2, 0] });
  batch.add(cream, new THREE.BoxGeometry(0.1, 0.05, 0.22), { pos: at(west - 0.045, 0.025, 0.02) });
  // Slit windows climbing the south and west faces like the stair inside,
  // in the bands the tube leaves free (it passes the south face at 1.0 and the
  // west face at 0.8 and 1.7)
  const south = TOWER_HALF + 0.001;
  for (const [x, y] of [[0.09, 0.48], [-0.09, 0.71]]) {
    batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.04, 0.15, 0.012), { pos: at(x, y, south) });
  }
  for (const [y, z] of [[1.13, 0.09], [1.36, -0.09]]) {
    batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.012, 0.15, 0.04), { pos: at(west - 0.001, y, z) });
  }
  // The round window on the south face, under the launch deck, with a calm pearl inside
  const EYE_Y = 1.42;
  batch.add(gold, new THREE.TorusGeometry(0.1, 0.011, 6, 36), { pos: at(0, EYE_Y, south + 0.004) });
  batch.add(stationRose(), new THREE.CircleGeometry(0.092, 32), { pos: at(0, EYE_Y, south + 0.001) });
  batch.add(light, new THREE.SphereGeometry(0.036, 14, 10), { pos: at(0, EYE_Y, south + 0.024) });

  // Short porcelain arms from the tower carry the tube along the turns
  const UNDER = TUBE_T + 0.006;
  const L = track.length;
  for (let s0 = 0.75; s0 < L - 0.2; s0 += 0.82) {
    const q = points[Math.round(s0 / PLAN_STEP)];
    if (!q || q.seg < 1 || q.seg > 3) continue;
    const radial = new THREE.Vector3(q.x - TX, 0, q.z - TZ);
    const dist = radial.length();
    radial.normalize();
    const end = new THREE.Vector3(q.x, q.y - UNDER, q.z).addScaledVector(radial, -0.03);
    const foot = new THREE.Vector3(TX, q.y - 0.16, TZ).addScaledVector(radial, Math.min(dist - 0.1, TOWER_HALF + 0.01));
    rod(batch, porcelain, foot, end, 0.022, 0.014);
    batch.add(gold, new THREE.SphereGeometry(0.019, 10, 8), { pos: end.toArray() as Point });
  }
  // Slim posts under the run-out, standing in the basin or on the lawn
  for (const s0 of [L - 1.05, L - 0.45]) {
    const q = points[Math.round(s0 / PLAN_STEP)];
    if (!q || q.y < 0.24 || Math.hypot(q.x - TX, q.z - TZ) < TOWER_HALF + 0.15) continue;
    const inBasin = !intoPool && ((q.x - BX) / BRX) ** 2 + ((q.z - BZ) / BRZ) ** 2 < 1;
    const floor = inBasin ? BASIN_WATER - 0.02 : 0;
    const top = q.y - UNDER;
    batch.add(porcelain, new THREE.CylinderGeometry(0.018, 0.024, top - floor, 10), { pos: [q.x, (top + floor) / 2, q.z] });
    batch.add(gold, new THREE.CylinderGeometry(0.03, 0.022, 0.014, 12), { pos: [q.x, top - 0.007, q.z] });
    if (!inBasin) batch.add(cream, new THREE.CylinderGeometry(0.05, 0.055, 0.03, 14), { pos: [q.x, 0.015, q.z] });
  }

  if (!intoPool) {
    // The basin: tiled wall, a soft mother-of-pearl rim, pale turquoise water
    batch.add(poolTileMaterial(), new THREE.CylinderGeometry(1, 1, 0.13, 56), { pos: [BX, 0.065, BZ], scale: [BRX, 1, BRZ], uvScale: 1.65 });
    const rim = Array.from({ length: 64 }, (_, i) => {
      const a = i / 64 * Math.PI * 2;
      return new THREE.Vector3(BX + Math.cos(a) * BRX, 0.14, BZ + Math.sin(a) * BRZ);
    });
    batch.add(nacre(PEARL_INSIDE, NACRE_GLOW), new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), 96, 0.04, 8, true)
      .translate(0, -0.14, 0).scale(1, 0.62, 1).translate(0, 0.14, 0), {});
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 56).scale(BRX * 0.97, BRZ * 0.97, 1), poolBasinWaterMaterial());
    water.rotation.x = -Math.PI / 2;
    water.position.set(BX, BASIN_WATER, BZ);
    water.userData.waterSurface = true;
    water.userData.noAO = true;
    root.add(water);
    root.userData.bubbleEmitter = new THREE.Vector3(BX, BASIN_WATER + 0.02, BZ);
    // A small ladder at the south rim and two lamps on the rim
    for (const u of [-0.07, 0.07]) {
      batch.add(gold, new THREE.TorusGeometry(0.06, 0.009, 6, 14, Math.PI), {
        pos: [BX + 0.32 + u, 0.17, BZ + BRZ * 0.9 - 0.06], rot: [0, Math.PI / 2, 0]
      });
    }
    for (const a of [Math.PI * 0.18, Math.PI * 0.82]) {
      const x = BX + Math.cos(a) * BRX * 1.0, z = BZ + Math.sin(a) * BRZ * 1.0;
      batch.add(deep, new THREE.CylinderGeometry(0.022, 0.03, 0.16, 12), { pos: [x, 0.22, z] });
      batch.add(gold, new THREE.CylinderGeometry(0.03, 0.03, 0.01, 12), { pos: [x, 0.305, z] });
      batch.add(light, new THREE.SphereGeometry(0.03, 12, 8), { pos: [x, 0.335, z] });
    }
  }
  batch.flushInto(root);

  root.userData.bounceColor = tower.color;
  root.userData.nightLightOffset = new THREE.Vector3(TX, CANOPY_Y - 0.1, TZ);
  root.userData.nightLightColor = 0xffd9a8;
  if (intoPool) {
    const last = points[points.length - 1];
    const splash = addSplash(root, last.x, 1.82);
    root.userData.animateRide = splash;
    splash(0);
  }
  return root;
}

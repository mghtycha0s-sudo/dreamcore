import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { TERRACE_STEP } from '../../state/worldState';
import { createRng } from '../../utils/prng';
import {
  PASTEL,
  StaticGeometryBatcher,
  elsewhereMaterial,
  orbMaterial,
  pastelMaterial,
  sharedLampMaterial,
  sharedWindowMaterial,
  houseWallMaterial
} from './buildingBuilders';
import { CALM_BANDS, CALM_HATCH, ensembleWallColor } from './houseModuleBuilder';
import { surrealMode } from '../surrealFlag';
import { buildFloatingPenthouse, type PenthousePane } from './floatingPenthouse';

// ---------------------------------------------------------------------------
// Penthouse: a glass storey set on a Wohnmodul becomes a set-back glass pavilion
// with a roof terrace on the house below: deck, glass balustrade, a dream-water
// plunge pool under a hovering orb, lounger, parasol and planters.
// ---------------------------------------------------------------------------

// Grid sides in resolver order: N, E, S, W; angle turns a +z-facing plane outwards.
const SIDES = [
  { dx: 0, dz: -1, angle: Math.PI },
  { dx: 1, dz: 0, angle: Math.PI / 2 },
  { dx: 0, dz: 1, angle: 0 },
  { dx: -1, dz: 0, angle: -Math.PI / 2 }
] as const;

const DECK_EDGE = 0.448; // matches the house's storey band overhang
const DECK_TOP = 0.03;

/** Mullions, posts and the flue: original near-black, Surreal-Test warm taupe. */
const ORIGINAL_FRAME = 0x3d3a4f, CALM_FRAME = 0x9a8682;
/** Sofa, lounger pads and bistro stools, picked by seed % 3. */
const ORIGINAL_SOFA_COLORS = [PASTEL.rose, PASTEL.mint, PASTEL.lilac];
const CALM_SOFA_COLORS = [CALM_BANDS.blush, CALM_BANDS.peach, CALM_BANDS.cream];
/** Bistro parasols over a shop, picked by seed % 3 (Surreal-Test: no mint). */
const ORIGINAL_BISTRO_SHADES = [PASTEL.coral, PASTEL.mint, PASTEL.rose];
const CALM_BISTRO_SHADES = [PASTEL.coral, PASTEL.peach, PASTEL.rose];

type Batch = StaticGeometryBatcher;
type At = (along: number, out: number) => [number, number];

/** Original look: a dark round skylight on every unit and, on the lead flat, a dark flue. */
function originalPavilionRoof(b: Batch, trim: THREE.Material, frame: THREE.Material, xz: At,
  aMid: number, oMid: number, oMin: number, roofY: number, flue: boolean): void {
  const [sx, sz] = xz(aMid - 0.1, oMid);
  b.add(trim, new THREE.CylinderGeometry(0.09, 0.09, 0.03, 18), { pos: [sx, roofY + 0.015, sz] });
  b.add(sharedWindowMaterial, new THREE.CylinderGeometry(0.07, 0.07, 0.012, 18), { pos: [sx, roofY + 0.032, sz] });
  if (flue) {
    const [cx, cz] = xz(aMid + 0.2, oMin + 0.08);
    b.add(frame, new THREE.CylinderGeometry(0.022, 0.022, 0.16, 10), { pos: [cx, roofY + 0.08, cz] });
    b.add(frame, new THREE.CylinderGeometry(0.034, 0.034, 0.015, 10), { pos: [cx, roofY + 0.165, cz] });
  }
}

/**
 * Surreal-Test over a shop: one round hatch per joined row (lead unit only) with
 * a light lid, no flue. Penthouses on houses use the floating flat instead.
 */
function calmPavilionRoof(b: Batch, trim: THREE.Material, xz: At, aMid: number, oMid: number, roofY: number, lead: boolean): void {
  if (!lead) return;
  const [sx, sz] = xz(aMid - 0.1, oMid);
  b.add(trim, new THREE.CylinderGeometry(0.09, 0.09, 0.03, 18), { pos: [sx, roofY + 0.015, sz] });
  b.add(pastelMaterial(CALM_HATCH), new THREE.CylinderGeometry(0.07, 0.07, 0.012, 18), { pos: [sx, roofY + 0.032, sz] });
}

/** Original look: terracotta planters on the two front deck corners. */
function originalDeckPlanters(b: Batch, soil: THREE.Material, leaf: THREE.Material, xz: At,
  frontEdge: number, poolA: number, joinedMinus: boolean, joinedPlus: boolean): void {
  for (const s of [-1, 1]) {
    const a = s * (DECK_EDGE - 0.07);
    if (Math.abs(a - poolA) < 0.2 || (s < 0 ? joinedMinus : joinedPlus)) continue;
    const [x, z] = xz(a, frontEdge - 0.07);
    b.add(soil, new THREE.CylinderGeometry(0.05, 0.04, 0.07, 10), { pos: [x, DECK_TOP + 0.035, z] });
    b.add(leaf, new THREE.SphereGeometry(0.06, 10, 8), { pos: [x, DECK_TOP + 0.11, z], scale: [1, 1.3, 1] });
  }
}

export function buildPenthouse(
  host: THREE.Group,
  seed: number,
  level: number,
  ctx: AdjacencyContext,
  pane: PenthousePane
): void {
  const step = TERRACE_STEP;
  const batch = new StaticGeometryBatcher();
  const rng = createRng(seed * 5 + 11);
  // Surreal-Test: fewer roof items, no dark flue or dark skylights, no mint
  const calm = surrealMode();
  const frame = pastelMaterial(calm ? CALM_FRAME : ORIGINAL_FRAME);
  const trim = pastelMaterial(PASTEL.cream);
  const onShop = Boolean(ctx.penthouseOnShop);
  const deck = pastelMaterial(onShop ? 0xd9c8b4 : 0xc9a183);
  const wallTone = ctx.hostTone ?? (ctx.hostSeed !== undefined ? ensembleWallColor(ctx.hostSeed, ctx.hostSlot) : onShop ? 0xf2dcc8 : PASTEL.lilac);
  const wall = ctx.hostSeed !== undefined ? houseWallMaterial(wallTone, 0.35)
    : pastelMaterial(new THREE.Color(wallTone).lerp(new THREE.Color(PASTEL.cream), 0.35).getHex());
  const sofa = pastelMaterial((calm ? CALM_SOFA_COLORS : ORIGINAL_SOFA_COLORS)[seed % 3]);
  const leaf = pastelMaterial(0x659675);
  const soil = pastelMaterial(0xa16a52);

  const joinedAt = (side: number, k: number) => ((ctx.joinedStoreys?.[k] ?? 0) & (1 << side)) !== 0;
  const mixedAt = (side: number, k: number) => ((ctx.mixedStoreys?.[k] ?? 0) & (1 << side)) !== 0;
  const openAt = (side: number) => !joinedAt(side, 0) && !mixedAt(side, 0);

  // The terrace faces the placed front, or the first open side. Joined
  // penthouses ignore their own rotation so the whole row faces one way.
  const joinedAny = [0, 1, 2, 3].some(i => joinedAt(i, 0));
  let front = (2 + (ctx.rotation ?? 0)) % 4;
  if (joinedAny || !openAt(front)) front = [2, 1, 3, 0].find(openAt) ?? front;
  // Surreal-Test on a house: the floating flat (floatingPenthouse.ts). Shop
  // winter gardens and the original look keep the pavilion below.
  if (calm && !onShop) {
    buildFloatingPenthouse({ host, seed, level, ctx, pane, front, joinedAt, openAt, wall, wallTone, sofa, deck, frame });
    return;
  }
  const f = SIDES[front];
  const plusSide = SIDES.findIndex(s => s.dx === f.dz && s.dz === f.dx);
  const minusSide = (plusSide + 2) % 4;
  const backSide = (front + 2) % 4;

  // Frame of the front: along runs parallel to the facade, out points onto the terrace.
  const xz = (along: number, out: number): [number, number] => [f.dx * out + f.dz * along, f.dz * out + f.dx * along];
  const box = (material: THREE.Material, wAlong: number, h: number, dOut: number, along: number, y: number, out: number) => {
    const [x, z] = xz(along, out);
    batch.add(material, f.dx ? new THREE.BoxGeometry(dOut, h, wAlong) : new THREE.BoxGeometry(wAlong, h, dOut), { pos: [x, y, z] });
  };
  const yawFront = f.angle;
  const yawPlus = SIDES[plusSide].angle;
  const joinedMinus = joinedAt(minusSide, 0), joinedPlus = joinedAt(plusSide, 0);
  // One flat for the whole row: the first unit carries pool, chimney and sofa
  const lead = !joinedMinus;

  // Pavilion footprint; joined neighbours pull it out to the tile border
  const aMin = joinedAt(minusSide, 0) ? -0.5 : -0.36;
  const aMax = joinedAt(plusSide, 0) ? 0.5 : 0.36;
  const oMin = joinedAt(backSide, 0) ? -0.5 : -0.4;
  const oMax = 0.04;
  const aMid = (aMin + aMax) / 2, aW = aMax - aMin;
  const oMid = (oMin + oMax) / 2, oD = oMax - oMin;

  // Deck over the whole house roof
  const e = [0, 1, 2, 3].map(i => (joinedAt(i, 0) ? 0.5 : DECK_EDGE));
  batch.add(deck, new THREE.BoxGeometry(e[1] + e[3], 0.022, e[0] + e[2]), {
    pos: [(e[1] - e[3]) / 2, DECK_TOP - 0.011, (e[2] - e[0]) / 2]
  });

  for (let k = 0; k < level; k++) {
    const y0 = k * step + (k === 0 ? DECK_TOP : 0);
    const h = (k + 1) * step - 0.045 - y0;
    const yc = y0 + h / 2;

    // Corner posts (a shared border keeps just one)
    for (const a of [aMin, aMax]) {
      if (a === aMin && joinedMinus) continue;
      for (const o of [oMin, oMax]) box(frame, 0.026, h, 0.026, a, yc, o);
    }
    // Back wall: solid, house-toned, with a porthole on the first unit
    if (!joinedAt(backSide, k)) {
      box(wall, aW, h, 0.035, aMid, yc, oMin + 0.0175);
    }
    if (!joinedAt(backSide, k) && lead) {
      const [px, pz] = xz(aMid, oMin - 0.002);
      const rot: [number, number, number] = f.dx ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
      batch.add(trim, new THREE.CylinderGeometry(0.075, 0.075, 0.012, 18), { pos: [px, y0 + h * 0.58, pz], rot });
      const [qx, qz] = xz(aMid, oMin - 0.008);
      batch.add(sharedWindowMaterial, new THREE.CylinderGeometry(0.058, 0.058, 0.012, 18), { pos: [qx, y0 + h * 0.58, qz], rot });
    }
    // Front: floor-to-ceiling glass with slim mullions and a sliding door frame
    {
      const [x, z] = xz(aMid, oMax);
      pane(aW - 0.02, h - 0.01, x, yc, z, yawFront);
      for (const t of [-0.17, 0.17]) box(frame, 0.012, h, 0.016, aMid + t * aW, yc, oMax);
      box(frame, aW, 0.016, 0.03, aMid, y0 + 0.008, oMax);
    }
    // Sides: glass, with a mullion in the middle
    for (const [side, a] of [[minusSide, aMin], [plusSide, aMax]] as const) {
      if (joinedAt(side, k)) continue;
      const [x, z] = xz(a, oMid);
      pane(oD - 0.02, h - 0.01, x, yc, z, yawPlus);
      box(frame, 0.016, h, 0.012, a, yc, oMid);
    }
    // Slab: the top one overhangs as a canopy over the terrace
    const top = k === level - 1;
    const sa0 = top ? aMin - 0.05 : aMin, sa1 = top ? aMax + 0.05 : aMax;
    const so0 = top ? oMin - 0.04 : oMin, so1 = top ? oMax + 0.2 : oMax;
    box(trim, sa1 - sa0, 0.045, so1 - so0, (sa0 + sa1) / 2, (k + 1) * step - 0.0225, (so0 + so1) / 2);
    if (top) {
      box(frame, sa1 - sa0, 0.012, 0.012, (sa0 + sa1) / 2, (k + 1) * step - 0.05, so1 - 0.006);
      // Warm light strip under the canopy, running on across joined units
      const l0 = joinedMinus ? aMin : aMin + 0.14, l1 = joinedPlus ? aMax : aMax - 0.14;
      box(sharedLampMaterial, l1 - l0, 0.008, 0.02, (l0 + l1) / 2, (k + 1) * step - 0.05, oMax + 0.12);
    }

    // A glimpse of a home inside
    if (k === 0 && (!lead || onShop)) {
      const [px, pz] = xz(aMid + (seed % 2 ? 0.2 : -0.2), oMin + 0.1);
      batch.add(soil, new THREE.CylinderGeometry(0.04, 0.032, 0.06, 10), { pos: [px, y0 + 0.03, pz] });
      batch.add(leaf, new THREE.SphereGeometry(0.055, 10, 8), { pos: [px, y0 + 0.11, pz], scale: [1, 1.5, 1] });
    }
    if (k === 0 && lead && !onShop) {
      box(sofa, aW * 0.45, 0.06, 0.1, aMid - aW * 0.12, y0 + 0.03, oMin + 0.1);
      box(sofa, aW * 0.45, 0.09, 0.03, aMid - aW * 0.12, y0 + 0.075, oMin + 0.05);
      const [lx, lz] = xz(aMid + aW * 0.3, oMin + 0.1);
      batch.add(frame, new THREE.CylinderGeometry(0.006, 0.006, 0.26, 6), { pos: [lx, y0 + 0.13, lz] });
      batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.035, 10, 8), { pos: [lx, y0 + 0.28, lz] });
    }
  }

  // Roof of the pavilion: round skylight and a slim fireplace flue
  const roofY = level * step;
  if (calm) calmPavilionRoof(batch, trim, xz, aMid, oMid, roofY, lead);
  else originalPavilionRoof(batch, trim, frame, xz, aMid, oMid, oMin, roofY, lead && !onShop);

  // Terrace: the first unit gets plunge pool, hovering orb, lounger and parasol;
  // the rest of a joined row stays calm with a pair of loungers or a planter trough.
  const terraceOut = (oMax + e[front]) / 2 + 0.03;
  const poolSide = rng() < 0.5 ? -1 : 1;
  const poolA = lead && !onShop ? poolSide * 0.16 : 99;
  if (onShop) {
    // Winter garden over the shop: bistro tables under small parasols
    const tables = joinedMinus && joinedPlus ? [0] : [-0.17, 0.17];
    tables.forEach((a, i) => {
      const [x, z] = xz(a, terraceOut);
      batch.add(trim, new THREE.CylinderGeometry(0.055, 0.055, 0.012, 14), { pos: [x, DECK_TOP + 0.085, z] });
      batch.add(frame, new THREE.CylinderGeometry(0.008, 0.012, 0.08, 6), { pos: [x, DECK_TOP + 0.04, z] });
      for (const c of [-1, 1]) {
        const [sx, sz] = xz(a + c * 0.085, terraceOut);
        batch.add(sofa, new THREE.BoxGeometry(0.045, 0.045, 0.045), { pos: [sx, DECK_TOP + 0.0225, sz] });
      }
      if ((i + seed) % 2 === 0) {
        batch.add(frame, new THREE.CylinderGeometry(0.005, 0.005, 0.26, 6), { pos: [x, DECK_TOP + 0.2, z] });
        batch.add(pastelMaterial((calm ? CALM_BISTRO_SHADES : ORIGINAL_BISTRO_SHADES)[seed % 3]), new THREE.ConeGeometry(0.11, 0.045, 12), {
          pos: [x, DECK_TOP + 0.33, z]
        });
      }
    });
  } else if (lead) {
    box(trim, 0.3, 0.06, 0.2, poolA, DECK_TOP + 0.03, terraceOut);
    {
      const [x, z] = xz(poolA, terraceOut);
      const water = new THREE.Mesh(new THREE.PlaneGeometry(f.dx ? 0.15 : 0.25, f.dx ? 0.25 : 0.15), elsewhereMaterial(seed % 3));
      water.rotation.x = -Math.PI / 2;
      water.position.set(x, DECK_TOP + 0.062, z);
      host.add(water);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), orbMaterial(0xffb8e8));
      orb.position.set(x, DECK_TOP + 0.3, z);
      orb.userData.isFloatingOrb = true;
      orb.userData.orbPhase = (seed % 628) / 100;
      orb.userData.baseY = orb.position.y;
      host.add(orb);
    }
    // Lounger beside the pool
    const loungeA = -poolSide * 0.2;
    box(trim, 0.09, 0.03, 0.18, loungeA, DECK_TOP + 0.04, terraceOut);
    box(sofa, 0.08, 0.012, 0.17, loungeA, DECK_TOP + 0.061, terraceOut);
    box(trim, 0.09, 0.06, 0.03, loungeA, DECK_TOP + 0.08, terraceOut - 0.08);
    // Coral parasol (also in Surreal-Test: the one parasol of this terrace)
    {
      const [x, z] = xz(-poolSide * 0.33, terraceOut + 0.08);
      batch.add(frame, new THREE.CylinderGeometry(0.006, 0.006, 0.3, 6), { pos: [x, DECK_TOP + 0.15, z] });
      batch.add(pastelMaterial(PASTEL.coral), new THREE.ConeGeometry(0.13, 0.05, 12), { pos: [x, DECK_TOP + 0.3, z] });
    }
  } else if (seed % 2 === 0) {
    for (const a of [-0.13, 0.13]) {
      box(trim, 0.09, 0.03, 0.18, a, DECK_TOP + 0.04, terraceOut);
      box(sofa, 0.08, 0.012, 0.17, a, DECK_TOP + 0.061, terraceOut);
      box(trim, 0.09, 0.06, 0.03, a, DECK_TOP + 0.08, terraceOut - 0.08);
    }
  } else {
    box(wall, 0.5, 0.06, 0.09, 0, DECK_TOP + 0.03, terraceOut);
    for (const a of [-0.16, 0, 0.16]) {
      const [x, z] = xz(a, terraceOut);
      batch.add(leaf, new THREE.SphereGeometry(0.06, 10, 8), { pos: [x, DECK_TOP + 0.09, z], scale: [1.1, 0.8, 0.9] });
    }
  }

  // Glass balustrade along every open edge of the deck, planters on the front corners
  for (let i = 0; i < 4; i++) {
    if (!openAt(i)) continue;
    const { dx, dz, angle } = SIDES[i];
    const len = dx ? e[0] + e[2] : e[1] + e[3];
    const mid = dx ? (e[2] - e[0]) / 2 : (e[1] - e[3]) / 2;
    const edge = e[i] - 0.012;
    const at = (t: number, y: number): [number, number, number] => (dx ? [dx * edge, y, mid + t] : [mid + t, y, dz * edge]);
    pane(len - 0.02, 0.1, ...at(0, DECK_TOP + 0.06), angle);
    batch.add(trim, dx ? new THREE.BoxGeometry(0.022, 0.018, len) : new THREE.BoxGeometry(len, 0.018, 0.022), { pos: at(0, DECK_TOP + 0.118) });
    for (const t of [-0.5, 0, 0.5]) {
      batch.add(frame, new THREE.BoxGeometry(0.014, 0.11, 0.014), { pos: at(t * (len - 0.02), DECK_TOP + 0.055) });
    }
  }
  // Surreal-Test: no corner planters, the parasol is enough
  if (!calm) originalDeckPlanters(batch, soil, leaf, xz, e[front], poolA, joinedMinus, joinedPlus);

  batch.flushInto(host);
}

import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import type { PrismaJoint } from '../shaders/prismaFusion';
import { createRng } from '../../utils/prng';
import { TERRACE_STEP } from '../../state/worldState';
import {
  PASTEL,
  StaticGeometryBatcher,
  elsewhereMaterial,
  orbMaterial,
  pastelMaterial,
  pick,
  sharedLampMaterial,
  sharedWindowMaterial,
  houseWallMaterial
} from './buildingBuilders';
import { surrealMode } from '../surrealFlag';
import { addPortico, addSharedRoof, addStepTerrace } from './districtArchitecture';
import { addMoonArcade, addMoonArcadeLip, addMoonRoom, addMoonSkylight, moonPalette, moonSlab } from './moonHouse';

// ---------------------------------------------------------------------------
// Wohnmodul: stackable 1×1 house modules that fuse into one building
// ---------------------------------------------------------------------------
//
// Every house tile is a cube module; its level is the number of storeys.
// Neighbouring modules merge storey by storey: no wall between them, one
// continuous roof, windows and doors only on the outside. The roof of a lower
// neighbour becomes a terrace with a railing, reached by a glazed door.
// One storey is exactly one terrace step, so houses climbing the terraces
// fuse into a hillside settlement.

const INSET = 0.07; // free edge between the facade and the tile border
const PLINTH = 0.04;
const ARCADE_DEPTH = 0.17; // how far an arcade's ground-floor wall steps back
const FLOAT_LIFT = 0.2;    // gap under a floating top storey

const OLD_WALL_COLORS = [PASTEL.mint, PASTEL.mustard, PASTEL.peach, PASTEL.pink, PASTEL.lilac, PASTEL.coral, PASTEL.salmon, PASTEL.rose];
/** Cool pastels beside the warm ones (formerly the "Neue Hausfarben" switch, now standard). */
const SKY = 0x95c3ec, PERIWINKLE = 0xa3aef0, AQUA = 0x8fd6d0;
/** Original look: the old eight tones plus the three cool ones. */
const ORIGINAL_WALL_COLORS = [...OLD_WALL_COLORS, SKY, PERIWINKLE, AQUA];
/** Surreal-Test: the old eight tones only (no sky blue, periwinkle, aqua). */
const CALM_WALL_COLORS = OLD_WALL_COLORS;
export const wallColors = () => (surrealMode() ? CALM_WALL_COLORS : ORIGINAL_WALL_COLORS);
/** Original look: door, panel and parapet accents. */
const ORIGINAL_ACCENTS = [PASTEL.cream, PASTEL.cream, PASTEL.coral, PASTEL.lilac, PASTEL.mustard, PASTEL.rose];

/**
 * Surreal-Test: one warm family for doors, panels and shop fronts, at pastel
 * strength (rose, peach, cream, apricot and one muted sage). Replaces the
 * yellow, green, teal, blue and red bands and strips.
 */
export const CALM_BANDS = {
  cream: PASTEL.cream,
  blush: 0xecbcc3,
  peach: 0xf3c6ab,
  apricot: 0xf2cb9f,
  sage: 0xbfcab2,
  /** A deeper dusty rose and a warm taupe for frames, so windows still read */
  dustyRose: 0xcf9fa3,
  taupe: 0xc2a491
} as const;
const CALM_ACCENTS = [CALM_BANDS.cream, CALM_BANDS.cream, CALM_BANDS.blush, CALM_BANDS.peach, CALM_BANDS.apricot];

// Grid sides in resolver order: N, E, S, W
const SIDES = [
  { dx: 0, dz: -1 },
  { dx: 1, dz: 0 },
  { dx: 0, dz: 1 },
  { dx: -1, dz: 0 }
] as const;

type Facade = 'ribbon' | 'pair' | 'slots' | 'porthole' | 'blind';
const FACADES: Facade[] = ['ribbon', 'ribbon', 'pair', 'pair', 'slots', 'porthole', 'blind'];

// Pastel families for larger ensembles: each house takes its own tone, the
// cream plinth, bands and roofs keep the row together.
const OLD_WALL_FAMILIES = [
  [PASTEL.peach, PASTEL.pink, PASTEL.mustard, PASTEL.coral],
  [PASTEL.salmon, PASTEL.lilac, PASTEL.rose, PASTEL.apricot],
  [PASTEL.mint, PASTEL.peach, PASTEL.lilac, PASTEL.mustard],
  [PASTEL.pink, PASTEL.mint, PASTEL.apricot, PASTEL.lilac]
];

const NEW_WALL_FAMILIES = [
  [SKY, PASTEL.peach, PASTEL.lilac, PASTEL.mustard],
  [PERIWINKLE, PASTEL.mint, PASTEL.pink, PASTEL.apricot],
  [AQUA, PASTEL.coral, PERIWINKLE, PASTEL.peach]
];
/** Original look: row families, old and cool ones. */
const ORIGINAL_WALL_FAMILIES = [...OLD_WALL_FAMILIES, ...NEW_WALL_FAMILIES];

/**
 * Surreal-Test: rows of three or more houses colour each module from one warm
 * family (rose, peach, salmon, apricot, a warm cream, at most one muted sage).
 * In rows the slot colours read as bands along the ground floor; the old
 * families put mint, mustard and lilac stripes there.
 */
// Peach, pink, salmon and apricot taken 25 % towards cream (pastel strength)
const SOFT_PEACH = 0xf5bc98, SOFT_PINK = 0xf4b8c2, SOFT_SALMON = 0xf7c1ab, SOFT_APRICOT = 0xf7b683;
const WARM_CREAM = 0xf4dcc6, MUTED_SAGE = 0xc3ceb4;
const CALM_WALL_FAMILIES = [
  [SOFT_PEACH, SOFT_PINK, SOFT_APRICOT, WARM_CREAM],
  [SOFT_SALMON, SOFT_PINK, WARM_CREAM, SOFT_APRICOT],
  [SOFT_PINK, SOFT_PEACH, MUTED_SAGE, SOFT_SALMON],
  [SOFT_APRICOT, SOFT_SALMON, SOFT_PINK, WARM_CREAM]
];

/** Wall colour of one house module; shops fused to it adopt the same tone. */
export function ensembleWallColor(ensembleSeed: number, slot?: number): number {
  const families = surrealMode() ? CALM_WALL_FAMILIES : ORIGINAL_WALL_FAMILIES;
  if (slot !== undefined) return families[ensembleSeed % families.length][slot & 3];
  // The exact palette tone (no rounding)
  return pick(createRng(ensembleSeed), wallColors());
}

type Batch = StaticGeometryBatcher;
const ORIGINAL_RAIL_POSTS = [-0.42, -0.14, 0.14, 0.42];
const CALM_RAIL_POSTS = [-0.42, 0.42];
/** Original look: aqua pond of the roof garden. */
const ORIGINAL_ROOF_POND = 0x8fd3e0;
/** Surreal-Test: skylight pane and hatch lids a little darker than the cream roof, never near-black */
export const CALM_HATCH = 0xd8c6b2;

/** Coral parasol on a pole with a cream garden chair: the same in both looks. */
function terraceParasol(b: Batch, trim: THREE.Material, roofY: number, px: number, pz: number): void {
  b.addRepeated(trim, new THREE.CylinderGeometry(0.008, 0.008, 0.26, 6), { pos: [px, roofY + 0.13, pz] });
  b.addRepeated(pastelMaterial(PASTEL.coral), new THREE.ConeGeometry(0.16, 0.06, 10), { pos: [px, roofY + 0.28, pz] });
  b.addRepeated(pastelMaterial(PASTEL.cream), new THREE.BoxGeometry(0.07, 0.05, 0.07), { pos: [px + 0.1, roofY + 0.04, pz] });
}

/** Terracotta-peach planter box on a terrace or roof: the same in both looks. */
function terracePlanter(b: Batch, roofY: number): void {
  b.addRepeated(pastelMaterial(PASTEL.peach), new THREE.BoxGeometry(0.16, 0.08, 0.16), { pos: [0.12, roofY + 0.04, -0.12] });
}

/** Original look: roof garden with pond, pink and mint planter balls and a parasol. */
function originalRoofGarden(b: Batch, trim: THREE.Material, roofY: number): void {
  const gx = 0.5, gz = 0.5;
  b.add(trim, new THREE.BoxGeometry(0.64, 0.07, 0.64), { pos: [gx, roofY + 0.035, gz] });
  b.add(pastelMaterial(ORIGINAL_ROOF_POND), new THREE.BoxGeometry(0.54, 0.02, 0.54), { pos: [gx, roofY + 0.07, gz] });
  for (const [px, pz, c] of [[-0.42, 0.42, PASTEL.pink], [0.42, -0.42, PASTEL.mint]] as const) {
    b.addRepeated(pastelMaterial(PASTEL.peach), new THREE.BoxGeometry(0.16, 0.1, 0.16), { pos: [gx + px, roofY + 0.05, gz + pz] });
    b.addRepeated(pastelMaterial(c), new THREE.SphereGeometry(0.11, 12, 10), { pos: [gx + px, roofY + 0.2, gz + pz] });
  }
  b.addRepeated(trim, new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), { pos: [gx + 0.42, roofY + 0.15, gz + 0.42] });
  b.addRepeated(pastelMaterial(PASTEL.coral), new THREE.ConeGeometry(0.18, 0.06, 10), { pos: [gx + 0.42, roofY + 0.32, gz + 0.42] });
}

/** Surreal-Test: a sage lawn instead of the aqua pond, one pink-ball planter, the coral parasol; no mint ball. */
function calmRoofGarden(b: Batch, trim: THREE.Material, roofY: number): void {
  const gx = 0.5, gz = 0.5;
  b.add(trim, new THREE.BoxGeometry(0.64, 0.07, 0.64), { pos: [gx, roofY + 0.035, gz] });
  b.add(pastelMaterial(CALM_BANDS.sage), new THREE.BoxGeometry(0.54, 0.02, 0.54), { pos: [gx, roofY + 0.07, gz] });
  b.addRepeated(pastelMaterial(PASTEL.peach), new THREE.BoxGeometry(0.16, 0.1, 0.16), { pos: [gx - 0.42, roofY + 0.05, gz + 0.42] });
  b.addRepeated(pastelMaterial(PASTEL.pink), new THREE.SphereGeometry(0.11, 12, 10), { pos: [gx - 0.42, roofY + 0.2, gz + 0.42] });
  b.addRepeated(trim, new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), { pos: [gx + 0.42, roofY + 0.15, gz + 0.42] });
  b.addRepeated(pastelMaterial(PASTEL.coral), new THREE.ConeGeometry(0.18, 0.06, 10), { pos: [gx + 0.42, roofY + 0.32, gz + 0.42] });
}

/** Original look: parasol or planter on a terrace; water tank (accent colour) or dark skylight on a flat roof. */
function originalRoofLife(b: Batch, rng: () => number, roofRoll: number, terrace: boolean,
  trim: THREE.Material, accent: THREE.Material, roofY: number): void {
  if (terrace) {
    if (roofRoll > 0.45) {
      // A lone garden chair under a parasol on an empty terrace
      const px = (rng() - 0.5) * 0.3, pz = (rng() - 0.5) * 0.3;
      terraceParasol(b, trim, roofY, px, pz);
    } else {
      terracePlanter(b, roofY);
    }
  } else if (roofRoll < 0.22) {
    // Rounded rooftop water tank
    b.add(accent, new THREE.CylinderGeometry(0.1, 0.1, 0.18, 14), { pos: [-0.12, roofY + 0.09, -0.1] });
    b.add(trim, new THREE.CylinderGeometry(0.11, 0.11, 0.025, 14), { pos: [-0.12, roofY + 0.19, -0.1] });
  } else if (roofRoll < 0.42) {
    // Skylight box
    b.add(trim, new THREE.BoxGeometry(0.22, 0.07, 0.16), { pos: [0.08, roofY + 0.035, 0.06] });
    b.add(sharedWindowMaterial, new THREE.BoxGeometry(0.18, 0.012, 0.12), { pos: [0.08, roofY + 0.075, 0.06] });
  }
}

/**
 * Surreal-Test: a terrace keeps one parasol group or one planter, as in the
 * original. A flat roof gets one item on about 30 % of modules: a low tank in
 * the wall tone, a skylight with a light hatch instead of dark glass, or a
 * parasol group or terracotta planter. Nothing dark, nothing cool.
 */
function calmRoofLife(b: Batch, rng: () => number, roofRoll: number, terrace: boolean,
  trim: THREE.Material, roofTone: THREE.Material, roofY: number): void {
  if (terrace) {
    originalRoofLife(b, rng, roofRoll, true, trim, trim, roofY);
  } else if (roofRoll < 0.1) {
    b.add(roofTone, new THREE.CylinderGeometry(0.09, 0.09, 0.12, 14), { pos: [-0.12, roofY + 0.06, -0.1] });
    b.add(trim, new THREE.CylinderGeometry(0.1, 0.1, 0.02, 14), { pos: [-0.12, roofY + 0.13, -0.1] });
  } else if (roofRoll < 0.18) {
    b.add(roofTone, new THREE.BoxGeometry(0.22, 0.06, 0.16), { pos: [0.08, roofY + 0.03, 0.06] });
    b.add(pastelMaterial(CALM_HATCH), new THREE.BoxGeometry(0.18, 0.012, 0.12), { pos: [0.08, roofY + 0.065, 0.06] });
  } else if (roofRoll < 0.25) {
    terraceParasol(b, trim, roofY, 0.08, -0.06);
  } else if (roofRoll < 0.3) {
    terracePlanter(b, roofY);
  }
}

function rotateMask(mask: number, rotation: number): number {
  return ((mask >> rotation) | (mask << (4 - rotation))) & 15;
}

export function buildHouseModuleMesh(seed: number, level = 1, adjacency?: AdjacencyContext, moonPreview = false): THREE.Group {
  const STOREY = TERRACE_STEP;
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const floors = Math.max(1, Math.min(4, level));
  const isMoon = (k: number) => adjacency?.storeyDesigns ? adjacency.storeyDesigns[k] === 'moon' : moonPreview;
  const rng = createRng(seed);

  // One palette per connected ensemble keeps it readable as one building.
  const pal = createRng(adjacency?.ensemble?.seed ?? seed);
  const ensembleSeed = adjacency?.ensemble?.seed ?? seed;
  const slot = adjacency?.colorSlot;
  const ensembleWall = pick(pal, wallColors());
  // A house clicked to another colour brings its own tone (worked out by the resolver)
  const baseWall = adjacency?.wallTone ?? (slot !== undefined ? ensembleWallColor(ensembleSeed, slot) : ensembleWall);
  // One colour per house: an odd storey only in small ensembles, never in a coloured row
  // Surreal-Test: never an odd storey (it reads as a loud band)
  const altWall = slot !== undefined || surrealMode() ? (pick(pal, wallColors()), baseWall) : pick(pal, wallColors().filter(c => c !== baseWall));
  const calm = surrealMode();
  const district = calm && ((adjacency?.ensemble?.size ?? 1) > 1 || floors > 1 ||
    !!adjacency?.upperSection || !!adjacency?.coveredSection || !!adjacency?.fusedStoreys?.some(Boolean));
  const accent = pastelMaterial(pick(pal, calm ? CALM_ACCENTS : ORIGINAL_ACCENTS));
  const trim = pastelMaterial(PASTEL.cream);
  // Surreal-Test: roof parts in a light tone of the house's own wall, never red
  const roofTone = houseWallMaterial(baseWall, 0.45);

  const ms = adjacency?.moduleSides ?? [null, null, null, null];
  const mergedAt = (side: number, storey: number) => {
    const joined = adjacency?.joinedStoreys?.[storey];
    if (joined !== undefined) return (joined & (1 << side)) !== 0;
    const n = ms[side];
    return Boolean(n && n[0] <= storey && n[1] >= storey + 1);
  };
  // A shop storey beside this one fuses with it into one Geschäftshaus: flush, no facade between.
  const fusedAt = (side: number, storey: number) => ((adjacency?.fusedStoreys?.[storey] ?? 0) & (1 << side)) !== 0;
  const closedAt = (side: number, storey: number) => mergedAt(side, storey) || fusedAt(side, storey);
  const extent = (side: number, storey: number) => (closedAt(side, storey) ? 0.5 : 0.5 - INSET);

  // Door side: towards a path if possible, otherwise the placed front.
  let doorSide = -1;
  const pathSides = (adjacency?.pavedNeighborMask ?? 0) | (adjacency?.pathConnectMask ?? 0);
  for (let i = 0; i < 4; i++) if (pathSides & (1 << i) && !closedAt(i, 0)) { doorSide = i; break; }
  if (doorSide < 0) {
    const rotation = adjacency?.rotation ?? 0;
    for (let i = 0; i < 4; i++) if (rotateMask(1 << i, rotation) === 4 && !closedAt(i, 0)) doorSide = i;
  }
  if (doorSide < 0) for (let i = 0; i < 4; i++) if (!closedAt(i, 0)) { doorSide = i; break; }

  // Plinth under the exposed ground floor
  if (!adjacency?.upperSection) {
    const e = [0, 1, 2, 3].map(i => (closedAt(i, 0) ? 0.5 : 0.5 - INSET + 0.03));
    if (isMoon(0) || district) batch.add(trim, moonSlab(e, PLINTH));
    else batch.add(trim, new THREE.BoxGeometry(e[1] + e[3], PLINTH, e[0] + e[2]), {
      pos: [(e[1] - e[3]) / 2, PLINTH / 2, (e[2] - e[0]) / 2]
    });
  }

  // Dreamcore break: in some ensembles the fourth storey hovers above a glowing seam.
  const floating = floors === 4 && createRng((adjacency?.ensemble?.seed ?? seed) * 3 + 17)() < 0.45;
  const topBatch = floating ? new StaticGeometryBatcher() : batch;
  const floater = new THREE.Group();
  if (floating) {
    floater.position.y = FLOAT_LIFT;
    floater.userData.isHovering = true;
    floater.userData.baseY = FLOAT_LIFT;
    floater.userData.orbPhase = ((adjacency?.ensemble?.seed ?? seed) % 628) / 100;
    const e = [0, 1, 2, 3].map(i => extent(i, 3) - (mergedAt(i, 3) ? 0 : 0.05));
    batch.add(orbMaterial(0xffb8e8), new THREE.BoxGeometry(e[1] + e[3], 0.025, e[0] + e[2]), {
      pos: [(e[1] - e[3]) / 2, 3 * STOREY + 0.05, (e[2] - e[0]) / 2]
    });
  }

  let terraceDoorPlaced = false;
  let lightOffset = new THREE.Vector3(0, 0.3, 0);

  const arcadeMask = adjacency?.arcadeMask ?? 0;
  const arcadeAt = (side: number) => (arcadeMask & (1 << side)) !== 0 && !closedAt(side, 0);
  // Mondarkaden: a one-storey moon house inside a straight moon row shares one arcade front.
  const moonArcade = adjacency?.moonArcade && floors === 1 && isMoon(0) && !adjacency.upperSection &&
    arcadeAt(adjacency.moonArcade.front) ? adjacency.moonArcade : undefined;

  for (let k = 0; k < floors; k++) {
    const y0 = k * STOREY;
    const B = floating && k === 3 ? topBatch : batch;
    const host = floating && k === 3 ? floater : group;
    const full = [0, 1, 2, 3].map(i => extent(i, k));
    // Keep a gallery aligned across a row. Leave passageways, terrace
    // doors and the circular fronts of moon houses clear.
    const upper = k > 0 || !!adjacency?.upperSection;
    const gallery = district && !isMoon(k);
    const canOpen = (i: number) => i >= 0 && !closedAt(i, k) &&
      !((adjacency?.mixedStoreys?.[k] ?? 0) & (1 << i)) && ms[i]?.[1] !== k;
    const street = [2, 3, 1, 0].find(i => arcadeAt(i) && canOpen(i));
    const portico = gallery ? street ?? [doorSide, 2, 3, 1, 0].find(canOpen) : undefined;
    const e = full.map((v, i) => v - (i === portico && upper ? 0.135
      : i === portico || (k === 0 && arcadeAt(i)) ? ARCADE_DEPTH : 0));
    const colorHash = (seed * 31 + k * 7) % 9;
    const moon = isMoon(k) ? moonPalette(seed) : undefined;
    const wall = moon ? pastelMaterial(moon.wall)
      : houseWallMaterial(colorHash === 0 ? altWall : baseWall, Math.min(0.3, k * 0.1));
    if (k === 0) group.userData.bounceColor = wall.color;
    const cx = (e[1] - e[3]) / 2, cz = (e[2] - e[0]) / 2;
    const sx = e[1] + e[3], sz = e[0] + e[2];
    const bandY = y0 + STOREY - 0.032;
    let prismaJoint: PrismaJoint | undefined;

    // Keep the eye on the chosen front, moving it around a corner when
    // neighbouring modules join that wall or need a glazed passage.
    const front = (2 + (adjacency?.rotation ?? 0)) % 4;
    const moonSide = moon && !moonArcade ? [front, (front + 1) % 4, (front + 3) % 4, (front + 2) % 4]
      .find(i => !closedAt(i, k) && !((adjacency?.mixedStoreys?.[k] ?? 0) & (1 << i))) : undefined;
    if (moonArcade) {
      B.add(wall, moonSlab(e, STOREY), { pos: [0, y0, 0] });
      lightOffset = addMoonArcade(B, host, full, e[moonArcade.front], moonArcade.front, moonArcade.centre, seed, y0);
    } else if (moonSide !== undefined) {
      const entry = k === 0 && !adjacency?.upperSection;
      addMoonRoom(B, host, wall, e, moonSide, y0, entry, seed);
      if (entry) {
        const { dx, dz } = SIDES[moonSide];
        lightOffset.set(dx * 0.56, 0.26, dz * 0.56);
      }
    } else if (gallery) {
      B.add(wall, moonSlab(e, STOREY), { pos: [0, y0, 0] });
      if (portico !== undefined) {
        prismaJoint = { height: bandY, radius: full[portico], sides: 1 << portico };
        addPortico(B, full, portico, y0, full[portico] - e[portico], upper ? 'loggia' : 'home', prismaJoint);
        if (!upper) {
          const { dx, dz } = SIDES[portico];
          lightOffset.set(dx * 0.49, 0.3, dz * 0.49);
        }
      }
    } else {
      B.add(wall, new THREE.BoxGeometry(sx, STOREY, sz), { pos: [cx, y0 + STOREY / 2, cz] });
    }

    // Storey band: overhangs on the outside, flush where the building continues.
    // Over an arcade it spans the full depth and forms the gallery ceiling.
    const o = [0, 1, 2, 3].map(i => (closedAt(i, k) ? 0 : 0.018));
    const bx = full[1] + full[3], bz = full[0] + full[2];
    const bcx = (full[1] - full[3]) / 2, bcz = (full[2] - full[0]) / 2;
    // The band rises a few millimetres above the wall top so the two never share a plane
    // (coplanar faces flicker against each other on every roof).
    if (moon || district) B.add(moon ? pastelMaterial(moon.roof) : trim,
      moonSlab(full.map((v, i) => v + o[i]), 0.04), { pos: [0, bandY, 0], prismaJoint });
    else B.add(trim, new THREE.BoxGeometry(bx + o[1] + o[3], 0.04, bz + o[0] + o[2]), {
      pos: [bcx + (o[1] - o[3]) / 2, y0 + STOREY - 0.012, bcz + (o[2] - o[0]) / 2]
    });

    if (k === 0) {
      for (let i = 0; i < 4; i++) {
        if (!arcadeAt(i) || moonArcade || i === portico) continue;
        const { dx, dz } = SIDES[i];
        const line = full[i] - 0.04;
        // Columns on a half-tile rhythm, so neighbouring modules continue the gallery.
        for (const t of [-0.25, 0.25]) {
          B.addRepeated(trim, new THREE.CylinderGeometry(0.032, 0.036, STOREY - 0.035, 10), {
            pos: dx ? [dx * line, (STOREY - 0.035) / 2, t] : [t, (STOREY - 0.035) / 2, dz * line]
          });
        }
      }
    }

    // Facades on every exposed side of this storey
    for (let i = 0; i < 4; i++) {
      if (closedAt(i, k) || i === moonSide || i === moonArcade?.front || i === portico) continue;
      const { dx, dz } = SIDES[i];
      const span = dx ? sz : sx;
      const mid = dx ? cz : cx;
      const at = (along: number, y: number, depth = 0.005): [number, number, number] =>
        dx ? [dx * (e[i] + depth), y, mid + along] : [mid + along, y, dz * (e[i] + depth)];
      const box = (w: number, h: number, t = 0.02) =>
        dx ? new THREE.BoxGeometry(t, h, w) : new THREE.BoxGeometry(w, h, t);

      const n = ms[i];
      const facesTerrace = Boolean(n && n[1] === k && n[0] < k);
      const winY = y0 + STOREY * 0.55;

      if ((adjacency?.mixedStoreys?.[k] ?? 0) & (1 << i)) {
        B.add(trim, box(0.27, 0.35, 0.027), { pos: at(0, y0 + 0.175, 0.014) });
        B.add(sharedWindowMaterial, box(0.18, 0.28, 0.014), { pos: at(0, y0 + 0.16, 0.029) });
        continue;
      }

      if (!moon && portico === undefined && k === 0 && i === doorSide && !adjacency?.upperSection) {
        const off = (rng() > 0.5 ? -1 : 1) * span * 0.18;
        B.add(accent, box(0.15, 0.27, 0.03), { pos: at(off, 0.135 + PLINTH * 0.5, 0.01) });
        B.add(trim, box(0.24, 0.025, 0.12), { pos: at(off, 0.32, 0.05) });
        B.add(sharedWindowMaterial, box(0.12, 0.12), { pos: at(-off, winY) });
        lightOffset = new THREE.Vector3(...at(off, 0.3, 0.25));
        continue;
      }

      if (facesTerrace && !terraceDoorPlaced) {
        // Glazed door onto the neighbour's roof terrace
        terraceDoorPlaced = true;
        B.add(sharedWindowMaterial, box(0.16, 0.3), { pos: at(0, y0 + 0.17) });
        B.add(trim, box(0.22, 0.025, 0.06), { pos: at(0, y0 + 0.34, 0.03) });
        continue;
      }

      if (moon || district) {
        // A quiet rhythm of tall, narrow panes on the secondary facades.
        for (const t of [-1, 0, 1]) {
          B.add(sharedWindowMaterial, box(0.055, 0.208), { pos: at(t * span * 0.15, winY) });
        }
        B.add(trim, box(span * 0.43, 0.027, 0.072), { pos: at(0, winY - 0.116, 0.023) });
        continue;
      }

      const faceRng = createRng(seed * 13 + i * 5 + k);
      const facade = FACADES[Math.floor(faceRng() * FACADES.length)];
      const oddity = faceRng();

      if (k >= 2 && oddity < 0.12) {
        // Dreamcore break: a door high up the facade, with no balcony and nowhere to go
        B.add(accent, box(0.15, 0.27, 0.03), { pos: at(0, y0 + 0.155, 0.01) });
        B.add(trim, box(0.2, 0.03, 0.035), { pos: at(0, y0 + 0.3, 0.015) });
        B.addRepeated(sharedLampMaterial, new THREE.SphereGeometry(0.025, 8, 6), { pos: at(0, y0 + 0.36, 0.03) });
        continue;
      }
      if (facade === 'blind' && oddity < 0.6) {
        // Dreamcore break: a window onto a sky that is not this one
        const view = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.24), elsewhereMaterial(seed % 3));
        view.position.set(...at(0, winY - 0.02, 0.012));
        view.rotation.y = [Math.PI, Math.PI / 2, 0, -Math.PI / 2][i];
        host.add(view);
        B.add(trim, box(0.21, 0.28, 0.012), { pos: at(0, winY - 0.02, 0.003) });
        continue;
      }
      if (facade === 'ribbon') {
        B.add(sharedWindowMaterial, box(span * 0.62, 0.09), { pos: at(0, winY) });
      } else if (facade === 'pair') {
        for (const s of [-1, 1]) B.add(sharedWindowMaterial, box(0.12, 0.13), { pos: at(s * span * 0.22, winY) });
      } else if (facade === 'slots') {
        for (const s of [-1, 0, 1]) B.add(sharedWindowMaterial, box(0.06, 0.22), { pos: at(s * span * 0.25, y0 + STOREY * 0.48) });
      } else if (facade === 'porthole') {
        const disc = new THREE.CylinderGeometry(0.075, 0.075, 0.02, 18);
        B.add(sharedWindowMaterial, disc, { pos: at(0, winY), rot: dx ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0] });
        B.add(trim, new THREE.CylinderGeometry(0.095, 0.095, 0.012, 18), {
          pos: at(0, winY, -0.002), rot: dx ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0]
        });
      } else {
        // Blind wall with a coloured panel
        B.add(accent, box(span * 0.4, STOREY * 0.5, 0.012), { pos: at(0, y0 + STOREY * 0.48) });
      }
    }
  }

  // Roof: continuous over the ensemble, a terrace with railing where a taller
  // neighbour looks onto it, otherwise a parapet lip.
  const roofY = floors * STOREY;
  if (!adjacency?.coveredSection) {
    const top = [0, 1, 2, 3].map(i => extent(i, floors - 1));
    const tallerNeighbour = ms.some((n, i) => n && n[1] > floors && mergedAt(i, floors - 1));
    // A moon roof in a building of several heights: one focal point per level roof,
    // and a terrace with a plaster rim where a taller part looks onto it.
    const stepRoof = isMoon(floors - 1) && !adjacency?.sharedRoof && !adjacency?.roofGarden && !moonArcade
      ? adjacency?.stepRoof : undefined;
    const squareTerrace = adjacency?.sharedRoof?.width === 2 && adjacency.sharedRoof.depth === 2;
    const open = [0, 1, 2, 3].map(i => {
      const n = ms[i];
      return !(n && mergedAt(i, floors - 1) && n[1] >= floors);
    });
    for (let i = 0; i < 4; i++) {
      // Terraces bring their own plaster rim instead of a railing.
      if (!open[i] || stepRoof?.overlooked || squareTerrace) continue;
      const { dx, dz } = SIDES[i];
      const len = dx ? top[0] + top[2] : top[1] + top[3];
      const mid = dx ? (top[2] - top[0]) / 2 : (top[1] - top[3]) / 2;
      const pos = (y: number): [number, number, number] =>
        dx ? [dx * (top[i] - 0.015), y, mid] : [mid, y, dz * (top[i] - 0.015)];
      if (tallerNeighbour) {
        // Thin railing: top rail plus a few posts
        topBatch.add(trim, dx ? new THREE.BoxGeometry(0.02, 0.02, len) : new THREE.BoxGeometry(len, 0.02, 0.02), { pos: pos(roofY + 0.13) });
        // Surreal-Test: only the two end posts
        for (const t of calm ? CALM_RAIL_POSTS : ORIGINAL_RAIL_POSTS) {
          const p = pos(roofY + 0.065);
          if (dx) p[2] += t * len; else p[0] += t * len;
          topBatch.addRepeated(trim, new THREE.BoxGeometry(0.018, 0.13, 0.018), { pos: p });
        }
      } else if (!district && !isMoon(floors - 1)) {
        topBatch.add(calm ? roofTone : accent, dx ? new THREE.BoxGeometry(0.03, 0.06, len) : new THREE.BoxGeometry(len, 0.06, 0.03), { pos: pos(roofY + 0.03) });
      }
    }

    if (moonArcade) addMoonArcadeLip(topBatch, top, top.map((_, i) => (closedAt(i, floors - 1) ? 0 : 0.018)), moonArcade.front, roofY);

    if (district && !isMoon(floors - 1)) {
      topBatch.add(roofTone, moonSlab(top, 0.012), { pos: [0, roofY + 0.008, 0] });
    }
    if (adjacency?.sharedRoof) addSharedRoof(topBatch, floating ? floater : group, adjacency.sharedRoof, roofY, false);
    else if (stepRoof?.overlooked) {
      addStepTerrace(topBatch, floating ? floater : group, roofY, top, open, stepRoof.bench, stepRoof.lead);
    }
    else if (adjacency?.roofGarden) (calm ? calmRoofGarden : originalRoofGarden)(topBatch, trim, roofY);

    // Rooftop life (the same rng calls in both looks, so the outside stairs stay put)
    const roofRoll = rng();
    if (!adjacency?.roofGarden && !adjacency?.sharedRoof) {
      if (isMoon(floors - 1)) {
        // In the Mondarkaden only the centre keeps its skylight, so the row reads as one building.
        // On a building of several heights each level roof keeps one (a terrace has its own).
        if (stepRoof ? stepRoof.lead && !stepRoof.overlooked : !moonArcade || moonArcade.centre) addMoonSkylight(topBatch, roofY);
      }
      else if (calm) calmRoofLife(topBatch, rng, roofRoll, tallerNeighbour, trim, roofTone, roofY);
      else originalRoofLife(topBatch, rng, roofRoll, tallerNeighbour, trim, accent, roofY);
    }
  }

  // A free-standing one- or two-storey module gets an outside stair to its roof.
  const standalone = (adjacency?.ensemble?.size ?? 1) === 1;
  const hasMoonRoom = moonPreview || adjacency?.storeyDesigns?.includes('moon');
  if (!district && !hasMoonRoom && standalone && !adjacency?.upperSection && !adjacency?.coveredSection && floors <= 2 && rng() > 0.45) {
    const side = [1, 3, 0, 2].find(i => i !== doorSide && !closedAt(i, 0)) ?? -1;
    if (side >= 0) {
      const { dx, dz } = SIDES[side];
      const steps = 6 * floors;
      const run = 0.8;
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const along = run / 2 - t * run;
        const off = 0.5 - INSET + 0.05;
        const p: [number, number, number] = dx ? [dx * off, roofY * t, along] : [along, roofY * t, dz * off];
        batch.add(trim, dx ? new THREE.BoxGeometry(0.1, 0.035, run / steps + 0.01) : new THREE.BoxGeometry(run / steps + 0.01, 0.035, 0.1), { pos: p });
      }
    }
  }

  // Dreamcore break: an outside stair that climbs into a blank wall and stops
  if (!district && !hasMoonRoom && !adjacency?.upperSection && !adjacency?.coveredSection && (!standalone || floors > 2)) {
    const stairSide = [1, 3, 0, 2].find(i => i !== doorSide && !arcadeAt(i) && !closedAt(i, 0) && !closedAt(i, 1)) ?? -1;
    if (floors >= 2 && stairSide >= 0 && createRng(seed * 7 + 3)() < 0.2) {
      const { dx, dz } = SIDES[stairSide];
      const steps = 8, run = 0.56, rise = STOREY * 1.3;
      const off = 0.5 - INSET + 0.05;
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const along = 0.3 - t * run;
        const p: [number, number, number] = dx ? [dx * off, rise * t, along] : [along, rise * t, dz * off];
        batch.add(trim, dx ? new THREE.BoxGeometry(0.1, 0.035, run / steps + 0.01) : new THREE.BoxGeometry(run / steps + 0.01, 0.035, 0.1), { pos: p });
      }
    }
  }

  // Fountain with a hovering orb in an empty enclosed courtyard (the tile south of here)
  if (adjacency?.courtFountain) {
    batch.add(trim, new THREE.CylinderGeometry(0.32, 0.34, 0.09, 24), { pos: [0, 0.045, 1] });
    batch.add(pastelMaterial(0x8fcfe0), new THREE.CylinderGeometry(0.27, 0.27, 0.02, 24), { pos: [0, 0.09, 1] });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 14), orbMaterial(0xffa25a));
    orb.position.set(0, 0.58, 1);
    orb.userData.isFloatingOrb = true;
    orb.userData.orbPhase = seed % 7;
    group.add(orb);
  }

  // Small blossom trees in the free inner corners of L-shaped ensembles
  for (const [dx, dz] of adjacency?.cornerGardens ?? []) {
    const px = dx * 0.72, pz = dz * 0.72;
    batch.addRepeated(trim, new THREE.BoxGeometry(0.24, 0.08, 0.24), { pos: [px, 0.04, pz] });
    batch.addRepeated(pastelMaterial(0x8a6f6a), new THREE.CylinderGeometry(0.02, 0.028, 0.34, 6), { pos: [px, 0.25, pz] });
    batch.addRepeated(pastelMaterial(PASTEL.pink), new THREE.SphereGeometry(0.16, 12, 10), { pos: [px, 0.48, pz] });
    batch.addRepeated(pastelMaterial(PASTEL.rose), new THREE.SphereGeometry(0.1, 12, 10), { pos: [px + 0.08, 0.58, pz - 0.05] });
  }

  batch.flushInto(group);
  if (floating) {
    topBatch.flushInto(floater);
    group.add(floater);
  }

  // Cancel the placed rotation: the module is laid out in grid directions.
  const angle = (adjacency?.rotation ?? 0) * Math.PI / 2;
  const up = new THREE.Vector3(0, 1, 0);
  for (const mesh of group.children) {
    mesh.position.applyAxisAngle(up, angle);
    mesh.rotateOnWorldAxis(up, angle);
  }
  for (const mesh of group.children) {
    if (mesh.userData.isFloatingOrb) mesh.userData.baseY = mesh.position.y;
  }
  group.userData.nightLightOffset = lightOffset.applyAxisAngle(up, angle);
  group.userData.nightLightColor = 0xffb27a;
  group.userData.nightLightPriority = 1;
  return group;
}

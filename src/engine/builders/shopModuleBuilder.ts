import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { TERRACE_STEP } from '../../state/worldState';
import { createRng } from '../../utils/prng';
import { DEFAULT_SHOP_VARIANT, type ShopVariant } from '../shopVariants';
import { createRibbedGlass } from '../shaders/architectureGlass';
import { CALM_BANDS, ensembleWallColor } from './houseModuleBuilder';
import { addPortico, addSharedRoof } from './districtArchitecture';
import { moonSlab } from './moonHouse';
import { surrealMode } from '../surrealFlag';
import { addSeat } from '../seats';
import {
  PAVING_HEIGHT, StaticGeometryBatcher, dreamFxUniforms, orbMaterial, pastelMaterial, pavingMaterial, pick,
  sharedLampMaterial, sharedWindowMaterial, houseWallMaterial
} from './buildingBuilders';

const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const IVORY = 0xf5dfb9;

/**
 * Every shop type has its own silhouette, not just its own colours:
 * - Café: arched windows, a scalloped awning, bistro tables, hanging sign, chimney
 * - Blumenladen: a glass front with mint glazing bars, planters, flower stands, greenhouse lantern
 * - Kiosk: a solid booth with a serving hatch, rolled shutter, magazine rack, glowing fridge, billboard
 */
/** Original look of the three shop types. */
const ORIGINAL_THEMES: Record<ShopVariant, {
  wall: number; frame: number; awning: number; counter: number; sign: number; lamp: number;
  goods: readonly number[];
}> = {
  cafe: {
    wall: 0xf4d9c9, frame: 0x6b3f3c, awning: 0xcd6872, counter: 0xa36553, sign: 0xffc28a, lamp: 0xffb178,
    goods: [0xf4deb8, 0xe9a2a3, 0xcda1c8]
  },
  florist: {
    wall: 0xe5f1e4, frame: 0x4f8f73, awning: 0x63ac8d, counter: 0x8a6a52, sign: 0xf8afd2, lamp: 0xf8bfc8,
    goods: [0xef9ab8, 0xf4c274, 0xd5a9ee, 0xf7dbc8, 0xf0868e]
  },
  kiosk: {
    wall: 0xd7dcf3, frame: 0x3d4a7a, awning: 0x637cba, counter: 0x6a6d9a, sign: 0xa6e7dc, lamp: 0xb7e6dc,
    goods: [0xeb8060, 0xa9d3bb, 0xbdb7ed, 0xe6be68]
  }
};

/**
 * Surreal-Test: the same shops from one warm pastel family. Café rose, florist
 * a muted sage, kiosk apricot; no dark red, green, navy or teal bands.
 */
let calmThemesCache: typeof ORIGINAL_THEMES | undefined;
/** Built on first use: CALM_BANDS comes from a module inside an import cycle. */
function calmThemes(): typeof ORIGINAL_THEMES {
  return calmThemesCache ??= {
    cafe: { ...ORIGINAL_THEMES.cafe, frame: CALM_BANDS.dustyRose, awning: CALM_BANDS.blush },
    florist: { ...ORIGINAL_THEMES.florist, wall: 0xf1efe3, frame: 0xa7b39b, awning: CALM_BANDS.sage },
    kiosk: { ...ORIGINAL_THEMES.kiosk, wall: 0xf5e3d4, frame: CALM_BANDS.taupe, awning: CALM_BANDS.apricot, sign: 0xffd4b2, lamp: 0xffcfa6 }
  };
}
const themesNow = () => (surrealMode() ? calmThemes() : ORIGINAL_THEMES);

/** Kiosk rolled shutter: original blue-grey, Surreal-Test warm grey. */
const ORIGINAL_SHUTTER = 0x9aa0b8, CALM_SHUTTER = 0xd2c0b5;
/** Flower bunches around the florist's roof lantern. */
const ORIGINAL_LANTERN_BUNCHES = 3, CALM_LANTERN_BUNCHES = 0;

type RoofBox = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => void;

/** Original look: brick chimney with a dark cap, beside a low wall box. */
function originalCafeChimney(box: RoofBox, wall: THREE.Material, roofY: number, cx: number, cz: number): void {
  box(pastelMaterial(0xb8746a), 0.075, 0.17, 0.075, cx, roofY + 0.085, cz);
  box(pastelMaterial(0x5b4a4e), 0.09, 0.02, 0.09, cx, roofY + 0.18, cz);
  box(wall, 0.16, 0.05, 0.12, -cx * 0.6, roofY + 0.025, -cz * 0.6);
}

/** Surreal-Test: a slimmer chimney in a tone of the wall with a cream cap (no dark cap). */
function calmCafeChimney(box: RoofBox, wall: THREE.Material, trim: THREE.Material, hostColor: number | undefined,
  roofY: number, cx: number, cz: number): void {
  const flue = hostColor !== undefined ? houseWallMaterial(hostColor, 0.2) : pastelMaterial(CALM_BANDS.peach);
  box(flue, 0.07, 0.13, 0.07, cx, roofY + 0.065, cz);
  box(trim, 0.085, 0.016, 0.085, cx, roofY + 0.138, cz);
  box(wall, 0.16, 0.05, 0.12, -cx * 0.6, roofY + 0.025, -cz * 0.6);
}

type ShopContext = Partial<Pick<AdjacencyContext, 'rotation' | 'shopVariants' | 'joinedStoreys' |
  'retailPassages' | 'mixedStoreys' | 'upperSection' | 'coveredSection' | 'pavedNeighborMask' |
  'fusedStoreys' | 'hostSeed' | 'hostSlot' | 'hostTone' | 'stationCounterSides' | 'ensemble' | 'sharedRoof'>>;

// Geschäftshaus: a shop fused with a house follows the house's facade line and bands.
const HOUSE_EDGE = 0.43;   // house facades sit 0.07 inside the tile border
const BAND_Y = 0.488;      // house storey band centre (STOREY - 0.012)
const BAND_H = 0.04;
const PLINTH_H = 0.04;

type PlaceOnWall = (material: THREE.Material, span: number, height: number, depth: number,
  along: number, y: number, outward?: number) => void;
/** Places a geometry built facing +z onto a wall, turned to face outward. */
type PutOnWall = (material: THREE.Material, geometry: THREE.BufferGeometry, along: number, y: number,
  outward: number) => void;

let glassMat: THREE.ShaderMaterial | undefined;
function shopGlass(): THREE.ShaderMaterial {
  return glassMat ??= createRibbedGlass(dreamFxUniforms.uTime, dreamFxUniforms.uGlow);
}

/** Upper half disc in the XY plane (facing +z): arch tops and awning scallops. */
function halfDisc(radius: number, thickness: number, upper = true): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius, radius, thickness, 14, 1, false, -Math.PI / 2, Math.PI);
  g.rotateX(upper ? -Math.PI / 2 : Math.PI / 2);
  return g;
}

function drawSign(variant: ShopVariant, place: PlaceOnWall, material: THREE.Material): void {
  const y = 0.448;
  const out = 0.025;
  const mark = (w: number, h: number, x: number, dy: number) => place(material, w, h, 0.012, x, y + dy, out);
  if (variant === 'cafe') {
    mark(0.083, 0.020, -0.010, -0.005);
    mark(0.016, 0.016, 0.041, 0.003);
    mark(0.106, 0.007, -0.005, -0.021);
    mark(0.008, 0.017, -0.017, 0.019);
  } else if (variant === 'florist') {
    mark(0.017, 0.017, 0, 0.005);
    for (const [x, dy] of [[-0.017, 0.016], [0.017, 0.016], [-0.015, -0.010], [0.015, -0.010], [0, 0.026]]) {
      mark(0.012, 0.012, x, dy);
    }
    for (const x of [-0.070, 0.070]) mark(0.040, 0.009, x, 0);
  } else {
    mark(0.129, 0.013, -0.004, 0.010);
    mark(0.086, 0.010, -0.026, -0.011);
    mark(0.018, 0.016, 0.052, -0.011);
  }
}

function displayItem(batch: StaticGeometryBatcher, variant: ShopVariant, color: number,
  x: number, y: number, z: number, turn: number): void {
  const paint = pastelMaterial(color);
  const dish = pastelMaterial(IVORY);
  if (variant === 'cafe') {
    batch.add(dish, new THREE.CylinderGeometry(0.033, 0.031, 0.008, 12), { pos: [x, y + 0.004, z] });
    batch.add(paint, new THREE.CylinderGeometry(0.023, 0.017, 0.039, 10), { pos: [x, y + 0.027, z] });
    batch.add(pastelMaterial(0x87523b), new THREE.CylinderGeometry(0.018, 0.018, 0.004, 10), {
      pos: [x, y + 0.048, z]
    });
    batch.add(dish, new THREE.TorusGeometry(0.011, 0.0035, 5, 9), {
      pos: [x + Math.cos(turn) * 0.021, y + 0.030, z + Math.sin(turn) * 0.021],
      rot: [0, -turn, 0]
    });
  } else if (variant === 'florist') {
    batch.add(pastelMaterial(0xba866c), new THREE.CylinderGeometry(0.025, 0.015, 0.040, 8), { pos: [x, y + 0.020, z] });
    const leaf = pastelMaterial(0x589770);
    batch.add(leaf, new THREE.SphereGeometry(0.030, 8, 6), {
      pos: [x, y + 0.054, z], scale: [1.05, 0.83, 0.96]
    });
    for (const t of [-1, 0, 1]) {
      batch.add(paint, new THREE.IcosahedronGeometry(0.015, 0), {
        pos: [x + Math.cos(turn) * t * 0.017, y + 0.075 - Math.abs(t) * 0.010, z + Math.sin(turn) * t * 0.017]
      });
    }
  } else {
    batch.add(paint, new THREE.BoxGeometry(0.038, 0.058, 0.032), { pos: [x, y + 0.029, z] });
    batch.add(dish, new THREE.BoxGeometry(0.0385, 0.012, 0.0325), { pos: [x, y + 0.033, z] });
  }
}

/** A cluster of blossoms on a short stem bunch (planters, buckets, baskets). */
function flowerBunch(batch: StaticGeometryBatcher, rng: () => number, goods: readonly number[],
  x: number, y: number, z: number, size: number): void {
  batch.add(pastelMaterial(0x5f9a6f), new THREE.IcosahedronGeometry(size * 0.9, 0), {
    pos: [x, y + size * 0.6, z], scale: [1.1, 0.8, 1.1]
  });
  for (let i = 0; i < 3; i++) {
    const a = rng() * Math.PI * 2;
    batch.add(pastelMaterial(pick(rng, goods)), new THREE.IcosahedronGeometry(size * 0.55, 0), {
      pos: [x + Math.cos(a) * size * 0.6, y + size * (1.1 + rng() * 0.4), z + Math.sin(a) * size * 0.6]
    });
  }
}

// ---------------------------------------------------------------------------
// Street fronts
// ---------------------------------------------------------------------------

interface FrontKit {
  batch: StaticGeometryBatcher;
  rng: () => number;
  variant: ShopVariant;
  theme: typeof ORIGINAL_THEMES[ShopVariant];
  place: PlaceOnWall;
  put: PutOnWall;
  span: number;
  /** Shop wall plaster and frame materials for this variant. */
  wall: THREE.Material;
  frame: THREE.Material;
  /** Ground floor facing a path: the shop spills out onto the street. */
  street: boolean;
  ground: boolean;
  /** Distance from the shop window back out to the street arcade. */
  recess: number;
  /** World position of a point on this wall (for loose props). */
  at: (along: number, outward: number) => [number, number];
  base: number;
  /** Group the props are laid out in; seats are reported relative to it. */
  host: THREE.Object3D;
}

function cafeFront(k: FrontKit): void {
  const { place, put, span, wall, frame, theme } = k;
  const awning = pastelMaterial(theme.awning);
  const wood = pastelMaterial(theme.counter);
  // Plaster front with one big arched window and an arched door
  place(wall, span, 0.07, 0.046, 0, 0.035);
  for (const along of [-span * 0.48, 0.07, span * 0.48]) place(wall, 0.05, 0.37, 0.046, along, 0.24);
  place(wall, span, 0.055, 0.046, 0, 0.41);
  const win = { along: -0.19, w: 0.32, h: 0.17 };
  place(frame, win.w + 0.028, win.h, 0.03, win.along, 0.155, 0.004);
  place(sharedWindowMaterial, win.w, win.h, 0.02, win.along, 0.155, 0.014);
  put(frame, halfDisc(win.w / 2 + 0.014, 0.03), win.along, 0.24, 0.004);
  put(sharedWindowMaterial, halfDisc(win.w / 2, 0.02), win.along, 0.24, 0.014);
  // Arched door with a little glass top
  place(wood, 0.15, 0.24, 0.03, 0.26, 0.19, 0.008);
  put(wood, halfDisc(0.075, 0.03), 0.26, 0.31, 0.008);
  put(sharedWindowMaterial, halfDisc(0.052, 0.02), 0.26, 0.31, 0.02);
  if (!k.ground) return;

  // Scalloped, striped awning over the window
  const overhang = k.recess ? 0.06 : k.street ? 0.15 : 0.07;
  for (let i = -4; i <= 4; i++) {
    const stripe = i % 2 ? pastelMaterial(IVORY) : awning;
    place(stripe, 0.094, 0.026, overhang, i * 0.094, 0.39, overhang / 2);
    put(stripe, halfDisc(0.047, 0.012, false), i * 0.094, 0.377, overhang);
  }
  // Hanging bracket sign with a glowing cup
  place(frame, 0.01, 0.01, 0.1, span * 0.42, 0.47, 0.05);
  place(wood, 0.012, 0.07, 0.075, span * 0.42, 0.43, 0.06);
  place(orbMaterial(theme.sign), 0.016, 0.03, 0.03, span * 0.42, 0.43, 0.06);
  if (!k.street) return;

  // Bistro tables with chairs on the pavement, and a chalkboard stand
  const metal = pastelMaterial(0x4a4450);
  for (const along of [-0.3, 0.02]) {
    const [tx, tz] = k.at(along, k.recess + 0.17);
    k.batch.add(metal, new THREE.CylinderGeometry(0.006, 0.012, 0.09, 6), { pos: [tx, k.base + 0.045, tz] });
    k.batch.add(pastelMaterial(IVORY), new THREE.CylinderGeometry(0.045, 0.045, 0.008, 14), { pos: [tx, k.base + 0.094, tz] });
    displayItem(k.batch, 'cafe', pick(k.rng, theme.goods), tx, k.base + 0.098, tz, k.rng() * 3);
    for (const s of [-1, 1]) {
      const [cx, cz] = k.at(along + s * 0.075, k.recess + 0.17);
      // A chair a Träumer can sit on, looking at the table
      addSeat(k.host, {
        object: k.host, local: new THREE.Vector3(cx, k.base + 0.062, cz),
        face: new THREE.Vector3(tx - cx, 0, tz - cz).normalize(), pose: 'sit'
      });
      k.batch.add(awning, new THREE.BoxGeometry(0.042, 0.008, 0.042), { pos: [cx, k.base + 0.058, cz] });
      k.batch.add(metal, new THREE.CylinderGeometry(0.004, 0.004, 0.058, 5), { pos: [cx, k.base + 0.029, cz] });
      const [bx, bz] = k.at(along + s * 0.097, 0.17);
      k.batch.add(metal, new THREE.BoxGeometry(0.006, 0.05, 0.006), { pos: [bx, k.base + 0.085, bz] });
    }
  }
  put(pastelMaterial(0x34303a), new THREE.BoxGeometry(0.05, 0.075, 0.03), 0.2, 0.04, k.recess + 0.13);
  put(wood, new THREE.BoxGeometry(0.058, 0.008, 0.036), 0.2, 0.081, k.recess + 0.13);
}

function floristFront(k: FrontKit, glassAt: (geo: THREE.BufferGeometry, along: number, y: number, outward: number) => void): void {
  const { place, put, span, wall, frame, theme, batch, rng } = k;
  // Low plinth, then a full glass front with mint glazing bars
  place(wall, span, 0.07, 0.046, 0, 0.035);
  place(wall, span, 0.05, 0.046, 0, 0.415);
  glassAt(new THREE.BoxGeometry(span * 0.92, 0.32, 0.01), 0, 0.23, 0.006);
  place(sharedWindowMaterial, span * 0.9, 0.3, 0.008, 0, 0.23, -0.012);
  for (const along of [-span * 0.47, -span * 0.16, span * 0.16, span * 0.47]) place(frame, 0.018, 0.33, 0.03, along, 0.235, 0.008);
  place(frame, span * 0.94, 0.014, 0.03, 0, 0.32, 0.008);
  place(frame, span * 0.94, 0.016, 0.03, 0, 0.075, 0.008);
  if (!k.ground) return;

  // Planter box along the window with a row of blossoms
  const wood = pastelMaterial(theme.counter);
  place(wood, span * 0.8, 0.045, 0.05, 0, 0.1, 0.035);
  for (let i = -3; i <= 3; i++) {
    const [fx, fz] = k.at(i * span * 0.11, 0.035);
    flowerBunch(batch, rng, theme.goods, fx, k.base + 0.115, fz, 0.022);
  }
  // Two hanging baskets under a short mint awning
  const awning = pastelMaterial(theme.awning);
  const overhang = k.street && !k.recess ? 0.11 : 0.06;
  place(awning, span * 0.94, 0.02, overhang, 0, 0.395, overhang / 2);
  for (const along of [-span * 0.42, span * 0.42]) {
    const [hx, hz] = k.at(along, overhang * 0.7);
    batch.add(pastelMaterial(0x6c5a4a), new THREE.CylinderGeometry(0.002, 0.002, 0.05, 4), { pos: [hx, k.base + 0.36, hz] });
    batch.add(wood, new THREE.SphereGeometry(0.03, 8, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), { pos: [hx, k.base + 0.335, hz] });
    flowerBunch(batch, rng, theme.goods, hx, k.base + 0.32, hz, 0.024);
  }
  if (!k.street) return;

  // Tiered flower stands with buckets on the pavement
  for (const along of [-0.27, 0.27]) {
    for (let step = 0; step < 3; step++) {
      const out = k.recess + 0.1 + step * 0.045;
      const top = 0.105 - step * 0.035;
      put(wood, new THREE.BoxGeometry(0.16, 0.012, 0.045), along, top, out);
      for (const off of [-0.05, 0, 0.05]) {
        const [bx, bz] = k.at(along + off, out);
        batch.add(pastelMaterial(0xc7cfd8), new THREE.CylinderGeometry(0.016, 0.012, 0.028, 8), { pos: [bx, k.base + top + 0.02, bz] });
        flowerBunch(batch, rng, theme.goods, bx, k.base + top + 0.03, bz, 0.018);
      }
    }
    for (const leg of [-0.07, 0.07]) put(wood, new THREE.BoxGeometry(0.01, 0.1, 0.1), along + leg, 0.05, k.recess + 0.145);
  }
}

function kioskFront(k: FrontKit): void {
  const { place, put, span, wall, frame, theme, batch, rng } = k;
  // Solid booth front with a serving hatch
  place(wall, span, 0.19, 0.046, 0, 0.095);
  place(wall, span, 0.07, 0.046, 0, 0.405);
  for (const along of [-span * 0.36, span * 0.36]) place(wall, span * 0.28, 0.18, 0.046, along, 0.28);
  place(frame, span * 0.46, 0.012, 0.05, 0, 0.19, 0.004);
  place(sharedWindowMaterial, span * 0.44, 0.17, 0.012, 0, 0.28, -0.01);
  // Rolled-up shutter above the hatch and the counter board in front of it
  const shutter = new THREE.CylinderGeometry(0.02, 0.02, span * 0.46, 10);
  shutter.rotateZ(Math.PI / 2);
  put(pastelMaterial(surrealMode() ? CALM_SHUTTER : ORIGINAL_SHUTTER), shutter, 0, 0.375, 0.02);
  place(pastelMaterial(theme.counter), span * 0.5, 0.014, 0.075, 0, 0.198, 0.04);
  for (let i = -2; i <= 2; i++) {
    const [gx, gz] = k.at(i * 0.07, 0.045);
    displayItem(batch, 'kiosk', pick(rng, theme.goods), gx, k.base + 0.205, gz, 0);
  }
  // Glowing "open" neon that is always on, though nobody is ever there
  place(orbMaterial(0xff8fc8), 0.07, 0.02, 0.01, span * 0.36, 0.325, 0.03);
  place(frame, 0.08, 0.03, 0.008, span * 0.36, 0.325, 0.024);
  if (!k.ground || !k.street) return;

  // Magazine rack and a humming drinks fridge on the pavement
  const metal = pastelMaterial(0x4a4450);
  put(metal, new THREE.BoxGeometry(0.11, 0.15, 0.012), -0.32, 0.075, k.recess + 0.13);
  for (let row = 0; row < 3; row++) {
    for (const off of [-0.03, 0.03]) {
      put(pastelMaterial(pick(rng, theme.goods)), new THREE.BoxGeometry(0.045, 0.04, 0.006), -0.32 + off, 0.035 + row * 0.045, k.recess + 0.138);
    }
  }
  put(pastelMaterial(0xe8ecf4), new THREE.BoxGeometry(0.1, 0.19, 0.08), 0.33, 0.095, k.recess + 0.1);
  put(orbMaterial(theme.sign), new THREE.BoxGeometry(0.075, 0.14, 0.004), 0.33, 0.1, k.recess + 0.142);
  put(frame, new THREE.BoxGeometry(0.1, 0.015, 0.08), 0.33, 0.2, k.recess + 0.1);
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

/** Connected shops share their floor and ceiling, with openings on exposed sides. */
export function buildShopModule(seed: number, level = 1, ctx?: ShopContext): THREE.Group {
  const root = new THREE.Group();
  // Laid out in grid directions: cancel the placed rotation like the other modules
  const shop = new THREE.Group();
  shop.rotation.y = (ctx?.rotation ?? 0) * Math.PI / 2;
  root.add(shop);
  const batch = new StaticGeometryBatcher();
  const glassPanels: THREE.BufferGeometry[] = [];
  const rng = createRng(seed);
  const flooring = pavingMaterial(1);
  const titledFront = (2 + (ctx?.rotation ?? 0)) % 4;
  const light = new THREE.Vector3(0, 0.39, 0);
  let roofFront = titledFront;
  // Part of a Geschäftshaus: the house colour, cream bands and plinth, house facade line
  const hostColor = ctx?.hostTone ?? (ctx?.hostSeed !== undefined ? ensembleWallColor(ctx.hostSeed, ctx.hostSlot) : undefined);
  const trim = pastelMaterial(0xf6ead6);
  const calm = surrealMode();
  const district = calm && ((ctx?.ensemble?.size ?? 1) > 1 || level > 1 ||
    !!ctx?.upperSection || !!ctx?.coveredSection || !!ctx?.fusedStoreys?.some(Boolean));

  const box = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    batch.add(material, new THREE.BoxGeometry(w, h, d), { pos: [x, y, z] });
  };
  for (let floor = 0; floor < level; floor++) {
    const variant = ctx?.shopVariants?.[floor] ?? DEFAULT_SHOP_VARIANT;
    const theme = themesNow()[variant];
    const wall = hostColor !== undefined ? houseWallMaterial(hostColor) : pastelMaterial(theme.wall);
    if (floor === 0) root.userData.bounceColor = wall.color;
    const frame = pastelMaterial(theme.frame);
    const awning = pastelMaterial(theme.awning);
    const counter = pastelMaterial(theme.counter);
    const sign = orbMaterial(theme.sign);
    const base = floor * TERRACE_STEP;
    const joined = ctx?.joinedStoreys?.[floor] ?? 0;
    const mixed = ctx?.mixedStoreys?.[floor] ?? 0;
    const passage = ctx?.retailPassages?.[floor] ?? 0;
    const fused = ctx?.fusedStoreys?.[floor] ?? 0;
    const openEdge = hostColor !== undefined || district ? HOUSE_EDGE : 0.465;
    const edges = SIDES.map((_, side) => ((joined | fused) & (1 << side)) ? 0.5 : openEdge);
    const x = (edges[1] - edges[3]) / 2;
    const z = (edges[2] - edges[0]) / 2;
    const width = edges[1] + edges[3];
    const depth = edges[0] + edges[2];
    if (district && floor === 0 && !ctx?.upperSection) {
      batch.add(trim, moonSlab(edges.map(v => v < 0.5 ? v + 0.03 : v), PLINTH_H));
    } else if (hostColor !== undefined && floor === 0 && !ctx?.upperSection) {
      // Cream plinth continuing the house's, stepping out a little on open sides
      const o = SIDES.map((_, side) => ((joined | fused) & (1 << side)) ? 0 : 0.03);
      box(trim, width + o[1] + o[3], PLINTH_H, depth + o[0] + o[2], x + (o[1] - o[3]) / 2, base + PLINTH_H / 2, z + (o[2] - o[0]) / 2);
    } else {
      box(flooring, width, PAVING_HEIGHT, depth, x, base + PAVING_HEIGHT / 2, z);
    }
    const ground = floor === 0 && !ctx?.upperSection;
    const paved = ground ? (ctx?.pavedNeighborMask ?? 0) : 0;
    const exposed = ~(joined | mixed | (district ? fused : 0)) & 15;
    const preferred = (paved & exposed) || (exposed & (1 << titledFront));
    const openFronts = preferred || (exposed & -exposed);
    if (floor === 0 && openFronts) roofFront = Math.log2(openFronts & -openFronts);
    const counters = ground ? ctx?.stationCounterSides ?? 0 : 0;
    const galleries = district ? openFronts & ~passage & ~counters : 0;
    const bandY = base + TERRACE_STEP - 0.032;
    const prismaJoint = { height: bandY, radius: HOUSE_EDGE, sides: galleries };
    if (district) {
      batch.add(trim, moonSlab(edges.map(v => v < 0.5 ? v + 0.018 : v), BAND_H),
        { pos: [0, bandY, 0], prismaJoint: galleries ? prismaJoint : undefined });
    } else box(wall, width, 0.037, depth, x, base + TERRACE_STEP - 0.019, z);

    SIDES.forEach(([dx, dz], side) => {
      const flag = 1 << side;
      if (joined & flag) return;
      // The house next door closes this side: one building, no wall in between
      if (fused & flag) return;
      const gallery = galleries & flag;
      const recess = gallery ? 0.12 : 0;
      if (gallery) addPortico(batch, edges, side, base, recess, 'shop', prismaJoint);
      const place: PlaceOnWall = (material, span, height, thickness, along, y, outward = 0) => {
        const distance = edges[side] - recess + outward;
        if (dx) box(material, thickness, height, span, dx * distance, base + y, z + along);
        else box(material, span, height, thickness, x + along, base + y, dz * distance);
      };
      const at = (along: number, outward: number): [number, number] => {
        const distance = edges[side] - recess + outward;
        return dx ? [dx * distance, z + along] : [x + along, dz * distance];
      };
      const angle = Math.atan2(dx, dz);
      const put: PutOnWall = (material, geometry, along, y, outward) => {
        const [px, pz] = at(along, outward);
        batch.add(material, geometry, { pos: [px, base + y, pz], rot: [0, angle, 0] });
      };
      const glassAt = (geometry: THREE.BufferGeometry, along: number, y: number, outward: number) => {
        const [px, pz] = at(along, outward);
        geometry.rotateY(angle);
        geometry.translate(px, base + y, pz);
        glassPanels.push(geometry);
      };
      const span = dx ? depth : width;
      if (district) {
        place(wall, span, 0.071, 0.04, 0, 0.435);
      } else if (hostColor !== undefined) {
        // The house's cream storey band runs on across the shop
        place(trim, span, BAND_H, 0.036, 0, BAND_Y);
      } else {
        // Surreal-Test: the fascia band in the pastel awning tone, not the dark frame
        place(calm ? awning : frame, span, 0.066, 0.030, 0, 0.445);
      }
      if (!district && floor === level - 1 && !ctx?.coveredSection) {
        place(wall, span, 0.041, 0.045, 0, 0.505 + (hostColor !== undefined ? 0.025 : 0));
      }
      if (ground && (ctx?.stationCounterSides ?? 0) & flag) {
        place(wall, span, 0.17, 0.046, 0, 0.085);
        for (const end of [-1, 1]) place(frame, 0.08, 0.24, 0.055, end * (span / 2 - 0.05), 0.29);
        place(counter, span - 0.10, 0.03, 0.14, 0, 0.18, 0.025);
        place(awning, span, 0.04, 0.16, 0, 0.39, 0.04);
        place(sharedLampMaterial, span * 0.62, 0.012, 0.022, 0, 0.365, 0.09);
        for (const [k, color] of theme.goods.entries()) place(pastelMaterial(color), 0.047, 0.052, 0.042, (k - 1.5) * 0.075, 0.221);
        return;
      }
      if (passage & flag) {
        // The open bay lines up with the arch on the glass hall's side.
        place(flooring, 0.44, PAVING_HEIGHT, 0.075, 0, PAVING_HEIGHT / 2, 0.036);
        for (const offset of [-0.325, 0.325]) place(wall, 0.21, 0.40, 0.036, offset, 0.222);
        for (const offset of [-0.215, 0.215]) place(frame, 0.024, 0.374, 0.049, offset, 0.217);
        place(sharedLampMaterial, 0.15, 0.013, 0.021, 0, 0.399, -0.024);
        return;
      }

      // Against a house or another module type: a calm closed wall, no awning poking into it
      if (mixed & flag) {
        place(wall, span, 0.4, 0.04, 0, 0.225);
        return;
      }

      const frontage = Boolean(openFronts & flag);
      if (!frontage) {
        place(wall, span, 0.36, 0.048, 0, 0.225);
        if (variant === 'florist') {
          // Climbing vines on the side walls
          for (let i = 0; i < 4; i++) {
            const along = (rng() - 0.5) * span * 0.7;
            const [vx, vz] = at(along, 0.03);
            for (let j = 0; j < 3; j++) {
              batch.add(pastelMaterial(j % 2 ? 0x4f8a5e : 0x6aa577), new THREE.IcosahedronGeometry(0.03, 0), {
                pos: [vx, base + 0.08 + i * 0.07 + j * 0.03, vz], scale: [1.2, 0.8, 0.6]
              });
            }
          }
        } else {
          place(awning, span * 0.52, 0.14, 0.026, 0, 0.243, 0.035);
          place(sharedWindowMaterial, span * 0.43, 0.103, 0.014, 0, 0.243, 0.056);
        }
        return;
      }

      const street = ground && (!ctx || Boolean(paved & flag));
      const kit: FrontKit = { batch, rng, variant, theme, place, put, span, wall, frame, street, ground, recess, at, base, host: shop };
      if (variant === 'cafe') cafeFront(kit);
      else if (variant === 'florist') floristFront(kit, glassAt);
      else kioskFront(kit);
      const outer: PlaceOnWall = (mat, w, h, d, u, y, out = 0) => place(mat, w, h, d, u, y, out + recess);
      if (gallery || hostColor !== undefined) outer(calm ? awning : frame, 0.34, 0.05, 0.016, 0, 0.445, 0.012);
      drawSign(variant, outer, street ? sign : wall);
      if (ground) {
        outer(flooring, 0.25, PAVING_HEIGHT, 0.075, 0, PAVING_HEIGHT / 2, district || hostColor !== undefined ? 0.066 : 0.031);
        light.set(dx * 0.49, 0.345, dz * 0.49);
      }
    });

    // Visible stock inside the shop, clear of the shared doorways and open walls.
    const shelfSide = SIDES.findIndex((_, side) => ((joined | passage | openFronts) & (1 << side)) === 0);
    if (shelfSide !== -1) {
      const [dx, dz] = SIDES[shelfSide];
      for (const y of [0.14, 0.24, 0.34]) {
        box(counter, dx ? 0.085 : 0.51, 0.022, dx ? 0.51 : 0.085, dx * 0.37, base + y, dz * 0.37);
        for (let i = -1; i <= 1; i++) {
          displayItem(batch, variant, pick(rng, theme.goods),
            dx * 0.368 + dz * i * 0.123, base + y + 0.011, dz * 0.368 + dx * i * 0.123, rng() * Math.PI);
        }
      }
    }

    box(sharedLampMaterial, 0.37, 0.014, 0.032, 0, base + TERRACE_STEP - 0.044, 0);

    // Roof feature on the topmost open shop floor
    if (floor === level - 1 && !ctx?.coveredSection) {
      const roofY = base + TERRACE_STEP;
      const [fdx, fdz] = SIDES[roofFront];
      if (ctx?.sharedRoof) addSharedRoof(batch, shop, ctx.sharedRoof, roofY, true);
      else if (variant === 'cafe') {
        const cx = -fdz * 0.26 - fdx * 0.22, cz = fdx * 0.26 - fdz * 0.22;
        if (calm) calmCafeChimney(box, wall, trim, hostColor, roofY, cx, cz);
        else originalCafeChimney(box, wall, roofY, cx, cz);
      } else if (variant === 'florist') {
        // Little greenhouse lantern on the roof
        const lantern = new THREE.BoxGeometry(0.42, 0.13, 0.42);
        lantern.translate(0, roofY + 0.065, 0);
        glassPanels.push(lantern);
        const roofCap = new THREE.ConeGeometry(0.31, 0.1, 4);
        roofCap.rotateY(Math.PI / 4);
        roofCap.translate(0, roofY + 0.18, 0);
        glassPanels.push(roofCap);
        for (const [ex, ez] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          box(frame, 0.016, 0.14, 0.016, ex * 0.21, roofY + 0.07, ez * 0.21);
        }
        box(frame, 0.44, 0.014, 0.44, 0, roofY + 0.136, 0);
        // Surreal-Test: the lantern alone, no flower bunches around it
        for (let i = 0; i < (calm ? CALM_LANTERN_BUNCHES : ORIGINAL_LANTERN_BUNCHES); i++) {
          flowerBunch(batch, rng, theme.goods, (rng() - 0.5) * 0.25, roofY + 0.005, (rng() - 0.5) * 0.25, 0.035);
        }
      } else {
        // Billboard facing the street
        const bx = fdx * 0.08, bz = fdz * 0.08;
        const along = fdx ? [0, 1] : [1, 0];
        for (const s of [-0.18, 0.18]) {
          box(frame, 0.018, 0.2, 0.018, bx + along[0] * s, roofY + 0.1, bz + along[1] * s);
        }
        const boardW = fdx ? 0.02 : 0.5, boardD = fdx ? 0.5 : 0.02;
        box(awning, boardW, 0.17, boardD, bx, roofY + 0.24, bz);
        box(sign, fdx ? 0.006 : 0.42, 0.11, fdx ? 0.42 : 0.006, bx + fdx * 0.012, roofY + 0.24, bz + fdz * 0.012);
        box(frame, fdx ? 0.03 : 0.52, 0.016, fdx ? 0.52 : 0.03, bx, roofY + 0.33, bz);
      }
    }
  }
  root.userData.nightLightOffset = light;
  root.userData.nightLightColor = themesNow()[ctx?.shopVariants?.[0] ?? DEFAULT_SHOP_VARIANT].lamp;
  root.userData.nightLightPriority = 0.9;
  batch.flushInto(shop);
  if (glassPanels.length) {
    const flat = glassPanels.map(g => {
      const n = g.index ? g.toNonIndexed() : g;
      for (const key of Object.keys(n.attributes)) if (key !== 'position' && key !== 'normal' && key !== 'uv') n.deleteAttribute(key);
      return n;
    });
    const merged = mergeFlat(flat);
    const glass = new THREE.Mesh(merged, shopGlass());
    glass.userData.noAO = true;
    glass.renderOrder = 2;
    shop.add(glass);
  }
  return root;
}

function mergeFlat(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (const g of parts) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0);
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { TERRACE_STEP } from '../../state/worldState';
import { createRng } from '../../utils/prng';
import { DEFAULT_SHOP_VARIANT, type ShopVariant } from '../shopVariants';
import {
  PAVING_HEIGHT, StaticGeometryBatcher, orbMaterial, pastelMaterial, pavingMaterial, pick,
  sharedLampMaterial, sharedWindowMaterial
} from './buildingBuilders';

const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const FRAME = 0x404853;
const IVORY = 0xf5dfb9;
const THEMES: Record<ShopVariant, {
  awning: number; counter: number; sign: number; lamp: number; goods: readonly number[];
}> = {
  cafe: {
    awning: 0xcd6872, counter: 0xa36553, sign: 0xffc28a, lamp: 0xffb178,
    goods: [0xf4deb8, 0xe9a2a3, 0xcda1c8]
  },
  florist: {
    awning: 0x63ac8d, counter: 0x5d7d69, sign: 0xf8afd2, lamp: 0xf8bfc8,
    goods: [0xef9ab8, 0xf4c274, 0xd5a9ee, 0xf7dbc8]
  },
  kiosk: {
    awning: 0x637cba, counter: 0x6a6d9a, sign: 0xa6e7dc, lamp: 0xb7e6dc,
    goods: [0xeb8060, 0xa9d3bb, 0xbdb7ed, 0xe6be68]
  }
};

type ShopContext = Partial<Pick<AdjacencyContext, 'rotation' | 'shopVariants' | 'joinedStoreys' |
  'retailPassages' | 'mixedStoreys' | 'upperSection' | 'coveredSection' | 'pavedNeighborMask'>>;

type PlaceOnWall = (material: THREE.Material, span: number, height: number, depth: number,
  along: number, y: number, outward?: number) => void;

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

/** Connected shops share their floor and ceiling, with openings on exposed sides. */
export function buildShopModule(seed: number, level = 1, ctx?: ShopContext): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const rng = createRng(seed);
  const fascia = pastelMaterial(FRAME);
  const plaster = pastelMaterial(IVORY);
  const flooring = pavingMaterial(1);
  const titledFront = (2 + (ctx?.rotation ?? 0)) % 4;
  const light = new THREE.Vector3(0, 0.39, 0);

  const box = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    batch.add(material, new THREE.BoxGeometry(w, h, d), { pos: [x, y, z] });
  };
  for (let floor = 0; floor < level; floor++) {
    const variant = ctx?.shopVariants?.[floor] ?? DEFAULT_SHOP_VARIANT;
    const theme = THEMES[variant];
    const awning = pastelMaterial(theme.awning);
    const counter = pastelMaterial(theme.counter);
    const sign = orbMaterial(theme.sign);
    const base = floor * TERRACE_STEP;
    const joined = ctx?.joinedStoreys?.[floor] ?? 0;
    const passage = ctx?.retailPassages?.[floor] ?? 0;
    const edges = SIDES.map((_, side) => (joined & (1 << side)) ? 0.5 : 0.465);
    const x = (edges[1] - edges[3]) / 2;
    const z = (edges[2] - edges[0]) / 2;
    const width = edges[1] + edges[3];
    const depth = edges[0] + edges[2];
    box(flooring, width, PAVING_HEIGHT, depth, x, base + PAVING_HEIGHT / 2, z);
    box(plaster, width, 0.037, depth, x, base + TERRACE_STEP - 0.019, z);

    const ground = floor === 0 && !ctx?.upperSection;
    const paved = ground ? (ctx?.pavedNeighborMask ?? 0) : 0;
    const exposed = ~(joined | (ctx?.mixedStoreys?.[floor] ?? 0)) & 15;
    const preferred = (paved & exposed) || (exposed & (1 << titledFront));
    const openFronts = preferred || (exposed & -exposed);

    SIDES.forEach(([dx, dz], side) => {
      const flag = 1 << side;
      if (joined & flag) return;
      const place = (material: THREE.Material, span: number, height: number, thickness: number,
        along: number, y: number, outward = 0) => {
        const distance = edges[side] + outward;
        if (dx) box(material, thickness, height, span, dx * distance, base + y, z + along);
        else box(material, span, height, thickness, x + along, base + y, dz * distance);
      };
      const span = dx ? depth : width;
      place(fascia, span, 0.066, 0.030, 0, 0.445);
      if (floor === level - 1 && !ctx?.coveredSection) {
        place(plaster, span, 0.041, 0.045, 0, 0.505);
      }
      if (passage & flag) {
        // The open bay lines up with the arch on the glass hall's side.
        place(flooring, 0.44, PAVING_HEIGHT, 0.075, 0, PAVING_HEIGHT / 2, 0.036);
        for (const offset of [-0.325, 0.325]) place(plaster, 0.21, 0.40, 0.036, offset, 0.222);
        for (const offset of [-0.215, 0.215]) place(fascia, 0.024, 0.374, 0.049, offset, 0.217);
        place(sharedLampMaterial, 0.15, 0.013, 0.021, 0, 0.399, -0.024);
        return;
      }

      const frontage = Boolean(openFronts & flag);
      if (!frontage) {
        place(plaster, span, 0.36, 0.048, 0, 0.225);
        place(awning, span * 0.52, 0.14, 0.026, 0, 0.243, 0.035);
        place(sharedWindowMaterial, span * 0.43, 0.103, 0.014, 0, 0.243, 0.056);
        return;
      }

      place(plaster, span, 0.063, 0.046, 0, 0.066);
      for (const along of [-span * 0.475, -0.139, 0.139, span * 0.475]) {
        place(fascia, 0.026, 0.325, 0.039, along, 0.24);
      }
      if (ground) {
        // A shop extends its awning and lights its sign when a path meets this door.
        const street = !ctx || Boolean(paved & flag);
        const overhang = street ? 0.13 : 0.052;
        const lettering = street ? sign : plaster;
        place(flooring, 0.25, PAVING_HEIGHT, 0.075, 0, PAVING_HEIGHT / 2, 0.031);
        for (const along of [-0.26, 0.26]) {
          place(counter, 0.18, 0.041, 0.112, along, 0.148, -0.093);
          for (let i = -1; i <= 1; i++) {
            const offset = along + i * 0.061;
            const distance = edges[side] - 0.095;
            displayItem(batch, variant, pick(rng, theme.goods),
              dx ? dx * distance : x + offset, base + 0.169, dx ? z + offset : dz * distance, rng() * Math.PI);
          }
          place(plaster, 0.214, 0.018, 0.017, along, 0.245, 0.016);
        }
        for (let i = -4; i <= 4; i++) {
          const stripe = i % 2 ? plaster : awning;
          place(stripe, 0.094, 0.031, overhang, i * 0.094, 0.367, overhang / 2);
          place(stripe, 0.094, 0.036, 0.019, i * 0.094, 0.35, overhang);
        }
        drawSign(variant, place, lettering);
        light.set(dx * 0.49, 0.345, dz * 0.49);
      } else {
        place(sharedWindowMaterial, 0.65, 0.22, 0.02, 0, 0.257, -0.007);
        place(awning, 0.71, 0.029, 0.081, 0, 0.137, 0.027);
        drawSign(variant, place, plaster);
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
  }
  root.userData.nightLightOffset = light;
  root.userData.nightLightColor = THEMES[ctx?.shopVariants?.[0] ?? DEFAULT_SHOP_VARIANT].lamp;
  root.userData.nightLightPriority = 0.9;
  batch.flushInto(root);
  return root;
}

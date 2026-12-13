import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { withCloudShadow } from '../../shaders/cloudShadow';
import { withMaterialShimmer } from '../../shaders/materialShimmer';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { buildHorse } from '../parkBuilders';
import { moonBrass } from '../stationArchitecture';
import { nacreMaterial, stucco } from './builtKit';
import { beam, calmGlow, cylinder, mysticGold, satin } from './mysticKit';

/*
 * "Blütenkarussell": an extra design of the Karussell (`park_carousel`, 2×2),
 * after docs/the-fold/Gebaeude.md, section 6. The striped cone becomes a flat
 * blossom of twelve petals, alternately cream and rose, each slightly raised
 * along its middle with a tip that curls up a little. A small opal dome in a
 * rose-gold collar sits in the centre instead of a crown. Under the rim hang
 * single glowing arches, one under each petal. Horses on gold poles, the four
 * crescent moons and the motion are the same as in the other carousels.
 * Calm satin surfaces, sparse rose gold (the Mondhaus' brass).
 */

interface BlossomPalette {
  name: string;
  /** Cream petals, the stem and the dais foot. */
  cream: number;
  /** Rose petals and the flare of the stem. */
  petal: number;
  /** The dais and the turning floor. */
  dais: number;
  /** Manes and the fine floor line. */
  deep: number;
  /** Crescent seats. */
  moon: number;
  /** Arches, small lights and the night light. */
  glow: number;
  /** Second horse coat next to cream. */
  coat: number;
  /** Mother-of-pearl petals instead of satin. */
  nacre?: boolean;
}

/** Colour variants by seed (a click on a built carousel moves to the next one). */
export const BLOSSOM_CAROUSEL_PALETTES: readonly BlossomPalette[] = [
  { name: 'Rosenblüte', cream: 0xf8ebdc, petal: 0xefb7c0, dais: 0xf4d8cf, deep: 0xd994a2, moon: 0xf5d99c, glow: 0xffe2c8, coat: 0xf3c6ab },
  { name: 'Aprikosenblüte', cream: 0xf6e6d1, petal: 0xf3bfa6, dais: 0xf6dcc6, deep: 0xdf9f86, moon: 0xf4d590, glow: 0xffe0b4, coat: 0xefb7c0 },
  { name: 'Altrosa', cream: 0xf6e6d1, petal: 0xcf9fa3, dais: 0xead0cb, deep: 0xb78089, moon: 0xf2d6a6, glow: 0xffdcd2, coat: 0xf6e6d1 },
  { name: 'Salbeigarten', cream: 0xf7ecdd, petal: 0xeab3b8, dais: 0xd3dcc6, deep: 0xa9bba0, moon: 0xf4dba0, glow: 0xfff0d6, coat: 0xbfcab2 },
  { name: 'Perlmutt', cream: 0xfaf3ec, petal: 0xf0d5d6, dais: 0xf3e8df, deep: 0xdcc0bc, moon: 0xf3e3c6, glow: 0xf4e6ff, coat: 0xe9dcef, nacre: true }
];

/** The opal of the centre dome (all variants). */
const OPAL = 0xf7eef2;

const nacreCache = new Map<number, THREE.MeshPhysicalMaterial>();
/** Mother-of-pearl with the city's cloud shadows and the ceramic shimmer, made once per colour. */
function nacre(color: number): THREE.MeshPhysicalMaterial {
  let material = nacreCache.get(color);
  if (!material) {
    material = withMaterialShimmer(withCloudShadow(nacreMaterial(color)), 'ceramic');
    nacreCache.set(color, material);
  }
  return material;
}

// Blossom roof: rim height, rise to the centre, petal tips beyond R
const PETALS = 12;
const STEP = Math.PI * 2 / PETALS;
const R_IN = 0.12;
const BULGE = 0.075;
const RISE = 0.24;
const THICK = 0.035;
const CREASE = 0.035;
const LIFT = 0.03;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Top surface height at (u across the petal, v from the centre out). */
function petalTop(u: number, v: number, roofY: number): number {
  const s = Math.sin(Math.PI * u);
  return roofY + RISE * (1 - Math.pow(v, 1.5)) - CREASE * (1 - s) * v + LIFT * s * smooth(0.7, 1, v);
}

function petalRadius(u: number, v: number, R: number): number {
  const edge = R + BULGE * Math.pow(Math.sin(Math.PI * u), 0.7);
  return R_IN + (edge - R_IN) * v;
}

/** Underside height of the roof at radius r and angle a (for the pole tops). */
function roofUnderside(r: number, a: number, R: number, roofY: number): number {
  const u = (((a / STEP) % 1) + 1) % 1;
  const edge = R + BULGE * Math.pow(Math.sin(Math.PI * u), 0.7);
  const v = Math.min(1, Math.max(0, (r - R_IN) / (edge - R_IN)));
  return petalTop(u, v, roofY) - THICK;
}

/**
 * One petal as a closed thin shell: a top facing up, the underside facing
 * down and the outer edge. Neighbouring petals share their side lines.
 */
function petalGeometry(a0: number, R: number, roofY: number, nu = 12, nv = 10): THREE.BufferGeometry {
  const top: THREE.Vector3[][] = [];
  const bottom: THREE.Vector3[][] = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu, a = a0 + STEP * u;
    const rowTop: THREE.Vector3[] = [], rowBottom: THREE.Vector3[] = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const r = petalRadius(u, v, R), y = petalTop(u, v, roofY);
      rowTop.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
      rowBottom.push(new THREE.Vector3(Math.cos(a) * r, y - THICK, Math.sin(a) * r));
    }
    top.push(rowTop);
    bottom.push(rowBottom);
  }
  const positions: number[] = [];
  const tri = (p: THREE.Vector3, q: THREE.Vector3, w: THREE.Vector3) => positions.push(p.x, p.y, p.z, q.x, q.y, q.z, w.x, w.y, w.z);
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      // Top faces up, underside faces down
      tri(top[i][j], top[i + 1][j], top[i][j + 1]);
      tri(top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]);
      tri(bottom[i][j], bottom[i][j + 1], bottom[i + 1][j]);
      tri(bottom[i + 1][j], bottom[i][j + 1], bottom[i + 1][j + 1]);
    }
    // Outer edge faces out
    tri(bottom[i][nv], top[i][nv], bottom[i + 1][nv]);
    tri(top[i][nv], top[i + 1][nv], bottom[i + 1][nv]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export function buildBlossomCarousel(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const n = BLOSSOM_CAROUSEL_PALETTES.length;
  const palette = BLOSSOM_CAROUSEL_PALETTES[((seed % n) + n) % n];
  const creamPetal = palette.nacre ? nacre(palette.cream) : satin(palette.cream);
  const rosePetal = palette.nacre ? nacre(palette.petal) : satin(palette.petal);
  const stem = satin(palette.cream), flare = satin(palette.petal);
  const footStone = stucco(palette.cream), daisStone = stucco(palette.dais);
  const gold = mysticGold(), rose = moonBrass(), opal = nacre(OPAL);
  const light = calmGlow(palette.glow);
  const R = 0.9, floorY = 0.14, roofY = 1.28;

  // Static dais: cream foot, a drum in the dais tone with a rose-gold edge, two cream steps
  const base = new StaticGeometryBatcher();
  cylinder(base, footStone, R + 0.08, R + 0.09, 0.03, [0, 0.015, 0], 64);
  cylinder(base, daisStone, R + 0.04, R + 0.05, 0.08, [0, 0.07, 0], 64);
  base.add(rose, new THREE.TorusGeometry(R + 0.045, 0.006, 4, 72), { pos: [0, 0.11, 0], rot: [-Math.PI / 2, 0, 0] });
  for (let k = 0; k < 2; k++) {
    const h = 0.1 - k * 0.05;
    base.add(footStone, new THREE.BoxGeometry(0.36, h, 0.08), { pos: [0, h / 2, R + 0.1 + k * 0.08] });
  }
  base.flushInto(root);

  // Everything above turns
  const rotor = new THREE.Group();
  const top = new StaticGeometryBatcher();
  cylinder(top, daisStone, R - 0.03, R - 0.03, 0.03, [0, floorY - 0.015, 0], 64);
  cylinder(top, footStone, 0.48, 0.48, 0.01, [0, floorY + 0.005, 0], 48);
  top.add(gold, new THREE.TorusGeometry(R - 0.05, 0.007, 4, 64), { pos: [0, floorY + 0.002, 0], rot: [-Math.PI / 2, 0, 0] });

  // Stem: a slim satin column that opens like a flower into the roof
  const flareY = roofY - 0.24, flareTop = roofY + 0.2;
  cylinder(top, stem, 0.09, 0.11, flareY - floorY, [0, (floorY + flareY) / 2, 0], 24);
  top.add(flare, new THREE.CylinderGeometry(0.2, 0.09, flareTop - flareY, 24, 1, true), { pos: [0, (flareY + flareTop) / 2, 0] });
  top.add(rose, new THREE.TorusGeometry(0.112, 0.008, 5, 28), { pos: [0, floorY + 0.02, 0], rot: [-Math.PI / 2, 0, 0] });
  top.add(rose, new THREE.TorusGeometry(0.094, 0.008, 5, 28), { pos: [0, flareY, 0], rot: [-Math.PI / 2, 0, 0] });

  // The blossom: twelve petals, alternately cream and rose
  for (let k = 0; k < PETALS; k++) {
    top.add(k % 2 ? rosePetal : creamPetal, petalGeometry(k * STEP, R, roofY));
  }
  // The opal centre in a fine rose-gold collar, instead of a crown
  const centreY = roofY + RISE;
  top.add(rose, new THREE.TorusGeometry(R_IN + 0.012, 0.011, 6, 32), { pos: [0, centreY, 0], rot: [-Math.PI / 2, 0, 0] });
  top.add(opal, new THREE.SphereGeometry(R_IN + 0.01, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), {
    pos: [0, centreY - 0.008, 0], scale: [1, 0.72, 1]
  });

  // Under the rim, one glowing arch under each petal, hung low enough to show
  // below the curled tip from the game camera, on a fine gold hanger, with
  // gold drops at its feet
  const archR = 0.11, archAt = R + 0.04, archY = roofY - 0.17;
  for (let k = 0; k < PETALS; k++) {
    const a = (k + 0.5) * STEP;
    const cx = Math.cos(a) * archAt, cz = Math.sin(a) * archAt;
    top.add(light, new THREE.TorusGeometry(archR, 0.013, 6, 20, Math.PI), { pos: [cx, archY, cz], rot: [0, -a + Math.PI / 2, 0] });
    beam(top, gold, new THREE.Vector3(cx, archY + archR, cz), new THREE.Vector3(cx, roofUnderside(archAt, a, R, roofY) + 0.01, cz), 0.005, 5);
    for (const side of [-1, 1]) {
      const tx = -Math.sin(a) * archR * side, tz = Math.cos(a) * archR * side;
      top.add(gold, new THREE.SphereGeometry(0.014, 8, 6), { pos: [cx + tx, archY - 0.008, cz + tz] });
    }
  }

  // Horses on gold poles, rising and falling in turn
  const horses: THREE.Group[] = [];
  const ringR = 0.66, horseY = 0.54;
  const mane = satin(palette.deep);
  const coats = [palette.cream, palette.petal, palette.cream, palette.coat];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const dx = Math.cos(a), dz = Math.sin(a);
    const poleTop = roofUnderside(ringR, a, R, roofY) + 0.01;
    beam(top, gold, new THREE.Vector3(dx * ringR, floorY, dz * ringR), new THREE.Vector3(dx * ringR, poleTop, dz * ringR), 0.011, 8);
    top.add(gold, new THREE.CylinderGeometry(0.024, 0.013, 0.03, 10), { pos: [dx * ringR, poleTop - 0.02, dz * ringR] });
    const horse = buildHorse(coats[(i + seed) % coats.length], gold, mane);
    horse.position.set(dx * ringR, horseY, dz * ringR);
    horse.scale.setScalar(1.3);
    horse.rotation.y = Math.atan2(-dx, -dz);
    rotor.add(horse);
    horses.push(horse);
    addSeat(root, { object: horse, local: new THREE.Vector3(0, 0.07, 0), face: new THREE.Vector3(1, 0, 0), pose: 'ride' });
  }
  // Inner ring: four crescent moons to sit in, a small light above each
  const moon = satin(palette.moon);
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * Math.PI / 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const yaw = Math.atan2(-dx, -dz);
    top.add(moon, new THREE.TorusGeometry(0.1, 0.04, 10, 20, Math.PI * 1.15), {
      pos: [dx * 0.34, floorY + 0.14, dz * 0.34], rot: [0, yaw, Math.PI * 0.93]
    });
    top.add(light, new THREE.SphereGeometry(0.018, 8, 6), { pos: [dx * 0.34, floorY + 0.27, dz * 0.34] });
    addSeat(root, {
      object: rotor, local: new THREE.Vector3(dx * 0.34, floorY + 0.06, dz * 0.34),
      face: new THREE.Vector3(-dz, 0, dx), pose: 'ride'
    });
  }
  top.flushInto(rotor);
  root.add(rotor);

  root.userData.nightLightOffset = new THREE.Vector3(0, roofY - 0.2, 0);
  root.userData.nightLightColor = palette.glow;
  root.userData.nightLightPriority = 1;

  root.userData.animateRide = (elapsed: number) => {
    rotor.rotation.y = -elapsed * 0.28 - seed % 12;
    horses.forEach((horse, i) => {
      const t = elapsed * 1.5 + i * Math.PI / 2;
      horse.position.y = horseY + Math.sin(t) * 0.055;
      horse.rotation.z = Math.cos(t) * 0.07;
    });
  };
  root.userData.animateRide(0);
  return root;
}

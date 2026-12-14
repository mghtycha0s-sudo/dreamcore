import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { withCloudShadow } from '../../shaders/cloudShadow';
import { withMaterialShimmer } from '../../shaders/materialShimmer';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { rideCycle } from '../flatRideBuilders';
import { moonPalette } from '../moonHouse';
import { moonBrass } from '../stationArchitecture';
import { nacreMaterial, roofTone } from './builtKit';
import { calmGlow, satin } from './mysticKit';

/*
 * "Teekränzchen": an extra design of the Teetassen (`park_teacups`, 2×2), not
 * tied to the Surreal-Test view.
 *
 * From afar: one big porcelain saucer as the turning floor, white with a broad
 * band in the house colour and a rose-gold lip, four large glazed teacups with
 * real ear handles on their own little saucers, and in the middle a tall
 * teapot on a tea warmer, with a pale glowing ring of steam floating above it.
 *
 * Up close: the teapot stands on a Stövchen, a little porcelain cage with a
 * tealight burning inside; its knob is a small pearl that hovers just above the
 * lid, the one quiet Mondhaus detail. Twelve tiny lights sit on the saucer's lip.
 *
 * Colours by seed: eleven light Mondhaus palettes (Mitternacht is left out,
 * it is too dark here), then Perlmutt. A click on a built ride moves on by one.
 * Same ride cycle and boarding as the other teacups; three seats per cup.
 */

interface TeaPalette {
  name: string;
  /** Saucer band, every other cup, teapot lid band: the house's light roof colour. */
  main: number;
  /** The other cups and the teapot body: wall colour drawn towards the roof colour. */
  second: number;
  /** Plain porcelain: the saucer floor, cup insides, little saucers, the tea warmer. */
  porcelain: number;
  /** Tealight, lip lights and the steam ring. */
  glow: number;
  nacre?: boolean;
}

const PORCELAIN = 0xfcf5ec;
const WARM_GLOW = 0xffe2bc;

const PEARL_TEA: TeaPalette = {
  name: 'Perlmutt', main: 0xf0d4df, second: 0xd9c8ea, porcelain: 0xfaf2ee, glow: 0xffe8f0, nacre: true
};

/** The light Mondhaus palettes (all but the last, Mitternacht), then Perlmutt. */
const LIGHT_PALETTES = 11;

export function teaPalette(seed: number): TeaPalette {
  const count = LIGHT_PALETTES + 1;
  const i = ((Math.trunc(seed) % count) + count) % count;
  if (i === LIGHT_PALETTES) return PEARL_TEA;
  const p = moonPalette(i);
  const main = p.roof;
  let second = new THREE.Color(p.wall).lerp(new THREE.Color(p.roof), 0.3).getHex();
  // Vanille: wall and roof are both near white, so the second colour is its
  // rosé accent, softened well towards cream
  if (i === 0) second = roofTone(p.accent, 0.5);
  return { name: p.name, main, second, porcelain: PORCELAIN, glow: WARM_GLOW };
}

const nacreCache = new Map<number, THREE.MeshPhysicalMaterial>();
/** Mother-of-pearl with cloud shadows and the ceramic shimmer, made once per colour. */
function nacre(color: number): THREE.MeshPhysicalMaterial {
  let material = nacreCache.get(color);
  if (!material) {
    material = withMaterialShimmer(withCloudShadow(nacreMaterial(color)), 'ceramic');
    nacreCache.set(color, material);
  }
  return material;
}

const v2 = (pts: number[][]) => pts.map(([r, y]) => new THREE.Vector2(r, y));

/** A tapering round piece from `a` to `b` (spout segments). */
function taper(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, sides = 14): THREE.BufferGeometry {
  const delta = b.clone().sub(a);
  const geo = new THREE.CylinderGeometry(rb, ra, delta.length(), sides);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
  geo.applyQuaternion(q);
  const mid = a.clone().lerp(b, 0.5);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}

// Layout
const DECK_Y = 0.115;        // top of the big saucer's floor
const CUP_COUNT = 4;
const RING_RADIUS = 0.57;    // cup centres
const CUP_SAUCER = 0.29;
const CUP_LIFT = 0.024;      // cup foot on its little saucer
const RIM_Y = 0.235;         // cup lip above the cup's foot
const SEAT_Y = 0.115;
const WARMER_H = 0.24;
const POT_Y = DECK_Y + WARMER_H + 0.02;
const STEAM_Y = POT_Y + 0.62;

/** A large teacup on its own small saucer; riders sit at local y≈SEAT_Y. */
function teacup(paint: THREE.Material, porcelain: THREE.Material, brass: THREE.Material): THREE.Group {
  const cup = new THREE.Group();
  const parts = new StaticGeometryBatcher();
  // The little saucer under the cup
  parts.add(porcelain, new THREE.LatheGeometry(v2([
    [0.001, 0.0], [0.19, 0.0], [0.25, 0.012], [0.285, 0.03], [CUP_SAUCER, 0.04], [0.278, 0.042],
    [0.24, 0.028], [0.19, CUP_LIFT], [0.001, CUP_LIFT]
  ]), 32), {});
  // Glazed outside: a short foot, a round belly and a softly flared lip
  const y = CUP_LIFT;
  parts.add(paint, new THREE.LatheGeometry(v2([
    [0.001, y], [0.115, y], [0.12, y + 0.025], [0.14, y + 0.03], [0.2, y + 0.055], [0.245, y + 0.1],
    [0.268, y + 0.155], [0.278, y + 0.2], [0.29, y + RIM_Y]
  ]), 32), {});
  // Inside: white porcelain walls, the floor and the bench ring glazed in the cup colour
  parts.add(porcelain, new THREE.LatheGeometry(v2([
    [0.29, y + RIM_Y], [0.262, y + 0.2], [0.254, y + 0.16], [0.245, y + 0.14]
  ]), 32), {});
  parts.add(paint, new THREE.LatheGeometry(v2([
    [0.245, y + 0.14], [0.215, y + 0.1], [0.14, y + 0.078], [0.001, y + 0.076]
  ]), 32), {});
  parts.add(paint, new THREE.TorusGeometry(0.15, 0.03, 8, 28), { pos: [0, y + 0.09, 0], rot: [-Math.PI / 2, 0, 0] });
  // The gold rim
  parts.add(brass, new THREE.TorusGeometry(0.284, 0.011, 6, 48), { pos: [0, y + RIM_Y, 0], rot: [-Math.PI / 2, 0, 0] });
  // A real ear handle: an open loop standing well out from the belly, from low
  // on the belly round to just under the lip, with a small thumb rest on top
  parts.add(paint, new THREE.TorusGeometry(0.075, 0.024, 8, 22, Math.PI * 1.417), {
    pos: [0.305, y + 0.14, 0], rot: [0, 0, -Math.PI * 0.761]
  });
  parts.add(paint, new THREE.SphereGeometry(0.024, 10, 8), { pos: [0.322, y + 0.232, 0], scale: [1.4, 0.6, 1.1] });
  parts.flushInto(cup);
  return cup;
}

export function buildPorcelainTeacups(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const p = teaPalette(seed);
  const glaze = (c: number) => p.nacre ? nacre(c) : satin(c);
  const porcelain = glaze(p.porcelain), main = glaze(p.main), second = glaze(p.second);
  const brass = moonBrass();
  const light = calmGlow(p.glow);

  // The big saucer: it turns as a whole, foot and all
  const floor = new THREE.Group();
  const deck = new StaticGeometryBatcher();
  // Underside and the broad coloured band up the rim
  deck.add(main, new THREE.LatheGeometry(v2([
    [0.001, 0.0], [0.62, 0.0], [0.64, 0.035], [0.72, 0.05], [0.86, 0.1], [0.94, 0.155], [0.965, 0.185],
    [0.95, 0.19], [0.9, 0.165], [0.84, DECK_Y + 0.012]
  ]), 64), {});
  // Porcelain floor and the white foot ring
  deck.add(porcelain, new THREE.LatheGeometry(v2([[0.845, DECK_Y + 0.012], [0.8, DECK_Y], [0.001, DECK_Y]]), 64), {});
  deck.add(porcelain, new THREE.CylinderGeometry(0.64, 0.66, 0.035, 48, 1, true), { pos: [0, 0.0175, 0] });
  // Rose-gold lip and a fine gold line where the band meets the floor
  deck.add(brass, new THREE.TorusGeometry(0.958, 0.011, 6, 96), { pos: [0, 0.188, 0], rot: [-Math.PI / 2, 0, 0] });
  deck.add(brass, new THREE.TorusGeometry(0.84, 0.005, 4, 96), { pos: [0, DECK_Y + 0.012, 0], rot: [-Math.PI / 2, 0, 0] });
  // Twelve small lights on the lip
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) * Math.PI / 6;
    deck.add(light, new THREE.SphereGeometry(0.026, 8, 6), { pos: [Math.cos(a) * 0.93, 0.175, Math.sin(a) * 0.93] });
  }
  // A painted rosette of twelve soft petals round the middle of the floor
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    deck.add(i % 2 ? second : main, new THREE.CircleGeometry(0.075, 18), {
      pos: [Math.cos(a) * 0.24, DECK_Y + 0.002, Math.sin(a) * 0.24], rot: [-Math.PI / 2, 0, -a], scale: [1.4, 0.8, 1]
    });
  }

  // The tea warmer: a porcelain cage of eight posts between two rings, a tealight inside
  deck.add(porcelain, new THREE.CylinderGeometry(0.135, 0.145, 0.03, 32), { pos: [0, DECK_Y + 0.015, 0] });
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 4;
    deck.add(porcelain, new THREE.CylinderGeometry(0.016, 0.02, WARMER_H - 0.05, 8), {
      pos: [Math.cos(a) * 0.115, DECK_Y + 0.03 + (WARMER_H - 0.05) / 2, Math.sin(a) * 0.15]
    });
  }
  deck.add(porcelain, new THREE.CylinderGeometry(0.15, 0.135, 0.035, 32), { pos: [0, DECK_Y + WARMER_H - 0.0025, 0] });
  deck.add(porcelain, new THREE.CylinderGeometry(0.06, 0.06, 0.035, 18), { pos: [0, DECK_Y + 0.047, 0] });
  deck.add(light, new THREE.SphereGeometry(0.045, 12, 10), { pos: [0, DECK_Y + 0.11, 0], scale: [1, 1.5, 1] });

  // The teapot: round body, a gold band at the lid, a lifted lid, spout and handle
  deck.add(second, new THREE.LatheGeometry(v2([
    [0.001, 0], [0.11, 0], [0.12, 0.018], [0.17, 0.04], [0.215, 0.1], [0.235, 0.17], [0.228, 0.24],
    [0.2, 0.3], [0.155, 0.34], [0.13, 0.35]
  ]), 40), { pos: [0, POT_Y, 0] });
  deck.add(brass, new THREE.TorusGeometry(0.132, 0.01, 6, 40), { pos: [0, POT_Y + 0.352, 0], rot: [-Math.PI / 2, 0, 0] });
  deck.add(main, new THREE.LatheGeometry(v2([
    [0.135, POT_Y + 0.352], [0.13, POT_Y + 0.375], [0.105, POT_Y + 0.41], [0.06, POT_Y + 0.432], [0.001, POT_Y + 0.437]
  ]), 32), {});
  // Spout: rises from the belly in three tapering pieces, a small lip at the end
  const spout = [
    new THREE.Vector3(0.17, POT_Y + 0.1, 0), new THREE.Vector3(0.28, POT_Y + 0.17, 0),
    new THREE.Vector3(0.34, POT_Y + 0.26, 0), new THREE.Vector3(0.39, POT_Y + 0.33, 0)
  ];
  const radii = [0.058, 0.04, 0.03, 0.026];
  for (let k = 0; k < 3; k++) {
    deck.add(second, taper(spout[k], spout[k + 1], radii[k], radii[k + 1]));
    if (k > 0) deck.add(second, new THREE.SphereGeometry(radii[k], 12, 8), { pos: spout[k].toArray() as [number, number, number] });
  }
  deck.add(porcelain, new THREE.TorusGeometry(0.026, 0.007, 6, 16), {
    pos: spout[3].toArray() as [number, number, number], rot: [-Math.PI / 2, 0.55, 0]
  });
  // Handle: a big open loop on the far side
  deck.add(second, new THREE.TorusGeometry(0.1, 0.024, 8, 22, Math.PI * 1.15), {
    pos: [-0.215, POT_Y + 0.18, 0], rot: [0, 0, Math.PI * 0.425]
  });
  // The pearl knob hovers a finger's breadth above the lid (batched with the lights)
  deck.add(light, new THREE.SphereGeometry(0.038, 16, 12), { pos: [0, POT_Y + 0.485, 0] });
  deck.flushInto(floor);
  root.add(floor);

  // The steam ring floats higher up
  const steam = new THREE.Group();
  const ring = new StaticGeometryBatcher();
  ring.add(light, new THREE.TorusGeometry(0.22, 0.026, 10, 56), { rot: [-Math.PI / 2, 0, 0] });
  ring.flushInto(steam);
  steam.position.y = STEAM_Y;
  root.add(steam);

  const cups = Array.from({ length: CUP_COUNT }, (_, i) => {
    const a = (i + 0.5) * Math.PI * 2 / CUP_COUNT;
    const c = teacup(i % 2 ? second : main, porcelain, brass);
    c.position.set(Math.cos(a) * RING_RADIUS, DECK_Y, Math.sin(a) * RING_RADIUS);
    floor.add(c);
    return c;
  });

  root.userData.nightLightOffset = new THREE.Vector3(0, DECK_Y + 0.12, 0);
  root.userData.nightLightColor = 0xffd9a8;
  root.userData.nightLightPriority = 0.8;

  const ride = rideCycle(seed, 3, 12, 3.5);
  root.userData.animateRide = (elapsed: number) => {
    const { travel } = ride.at(elapsed);
    floor.rotation.y = -travel * 0.5 - seed % 12;
    // Each cup turns at its own pace, every other one the opposite way
    cups.forEach((c, i) => {
      c.rotation.y = (i % 2 ? -1 : 1) * travel * (1.15 + ((i * 3) % 4) * 0.16) + i * 1.7 + seed % 7;
    });
    // The steam ring drifts up and down and sways
    steam.position.y = STEAM_Y + Math.sin(elapsed * 0.7) * 0.035;
    steam.rotation.set(Math.sin(elapsed * 0.45) * 0.14, 0, Math.cos(elapsed * 0.37) * 0.1);
  };
  root.userData.animateRide(0);

  // Three seats per cup round the bench, facing the middle of the cup
  for (const c of cups) {
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3 + Math.PI / 3;
      addSeat(root, {
        object: c, local: new THREE.Vector3(Math.cos(a) * 0.135, SEAT_Y, Math.sin(a) * 0.135),
        face: new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a)), pose: 'ride', gate: ride.gate, kind: 'rotor'
      });
    }
  }
  return root;
}

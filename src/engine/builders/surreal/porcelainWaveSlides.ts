import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { withCloudShadow } from '../../shaders/cloudShadow';
import { withMaterialShimmer } from '../../shaders/materialShimmer';
import { StaticGeometryBatcher, dreamFxUniforms, pastelMaterial, shadeLiftedPastel } from '../buildingBuilders';
import { poolTileMaterial, poolWaterMaterial } from '../liminalBuilders';
import { moonPalette } from '../moonHouse';
import { POOL_WATER_Y, addSplash } from '../poolBuilders';
import { moonBrass, stationRose } from '../stationArchitecture';
import { beam, nacreMaterial, roofTone } from './builtKit';
import { calmGlow, satin } from './mysticKit';

/*
 * "Porzellanwellen": an extra design of the Wellenrutschen (`park_wave_slides`,
 * 2×3, Schwimmbad). The classic design (parkBuilders.ts, buildWaveSlides)
 * stays as it was.
 *
 * From afar: one broad, straight band of three lanes side by side that runs
 * down in calm waves from a small start house into a wide pool, like the wave
 * slide of a childhood open-air bath. A straight stair with rose-gold rails
 * climbs the side, the start house sits on a rounded stucco tower.
 *
 * Up close: the lanes are glazed porcelain in the light Mondhaus roof colours,
 * divided by pale porcelain ridges, with water running down each one. The
 * start house has soft corners, an arched front and an arched side door; on
 * its roof lies the opal Mondhaus skylight (the only moon detail). The pool
 * has a mother-of-pearl rim, white tiles and a rose-gold ladder. At dusk a
 * pearl lamp glows in the start house, two window slits in the tower and two
 * pearl lights at the pool's front corners.
 *
 * Same function as the classic: Träumer slide down the middle lane
 * (`slidePath`), the pool releases soap bubbles, and with a swimming pool on
 * the south side the lanes run on into it with splashes instead of the own pool.
 */

interface WavePalette {
  name: string;
  /** Glazed lanes, outer faces of the band and the stair stringers. */
  lane: number;
  /** Tower and walls of the start house: the lane colour drawn towards cream. */
  wall: number;
  /** Mother-of-pearl lanes instead of glazed porcelain. */
  nacre?: boolean;
}

/** Light Mondhaus palettes in click order (no Vanille: too close to the porcelain; no Mitternacht: too dark). */
const PALETTE_ORDER = [6, 1, 2, 3, 4, 5, 7, 8, 9, 10] as const;
const PEARL_WAVES: WavePalette = { name: 'Perlmutt', lane: 0xf0d4df, wall: 0xf8efe8, nacre: true };

/** Colour by seed: ten light Mondhaus palettes, then Perlmutt. A click moves on by one. */
export function waveSlidePalette(seed: number): WavePalette {
  const count = PALETTE_ORDER.length + 1;
  const i = ((Math.trunc(seed) % count) + count) % count;
  if (i === PALETTE_ORDER.length) return PEARL_WAVES;
  const p = moonPalette(PALETTE_ORDER[i]);
  // The roof colour drawn a little towards the wall: still light, but clearly coloured beside the porcelain
  const lane = new THREE.Color(p.roof).lerp(new THREE.Color(p.wall), 0.4).getHex();
  return { name: p.name, lane, wall: roofTone(p.roof, 0.5) };
}

const PORCELAIN = 0xfbf3ea;
const CREAM = 0xfbf1e6;
const RIM_PEARL = 0xfbf3ec;
const WARM_GLOW = 0xffdcb8;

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

let laneWater: THREE.ShaderMaterial | undefined;
/** A thin, bright film of water running down the lanes: glints by day, a pale aqua shimmer at night. */
function runningWater(): THREE.ShaderMaterial {
  return laneWater ??= new THREE.ShaderMaterial({
    uniforms: { uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow },
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uGlow;
      varying vec2 vUv;
      void main() {
        float streak = pow(0.5 + 0.5 * sin(vUv.y * 24.0 - uTime * 3.2 + sin(vUv.x * 6.0 + uTime * 0.7) * 0.25), 6.0);
        float wet = sin(vUv.x * 3.14159);
        vec3 water = mix(vec3(0.86, 0.97, 1.02), vec3(0.62, 0.86, 1.08), uGlow * 0.6);
        gl_FragColor = vec4(water + streak * 0.22, wet * (0.16 + streak * 0.3));
      }
    `
  });
}

// --- Layout (local, unrotated: the start house in the north, the pool in the south) ---
const X0 = 0.14;            // middle of the band; the stair takes the west side
const LANE = 0.32;          // lane pitch
const TROUGH = 0.145;       // half width of a lane's glazed trough
const DIP = 0.05;           // depth of the trough
const WALL = 0.045;         // outer wall thickness
const UNDER = -0.07;        // underside of the band below the lane bottom
const TOP = 1.25;           // lane bottom at the start
const LOW = 0.19;           // lane bottom where the slope ends
const Z_HOUSE = -1.12;      // lanes begin inside the start house
const Z_START = -0.98;      // the drop begins at the house front
const Z_RUN = 0.70;         // the slope ends over the pool
const WAVES = 3;
const DECK = 1.225;         // floor of the start house
const HOUSE_X0 = -0.44, HOUSE_X1 = 0.72, HOUSE_Z = -1.215, HOUSE_D = 0.5;
const STAIR_X = -0.675, STAIR_W = 0.25, STAIR_FOOT = 0.22, STAIR_TOP = -0.9;
// The pool reaches north under the last wave, beside the stair foot: the lanes end out over the water
const POOL = { x: 0.2, z: 0.7, hx: 0.72, hz: 0.71, r: 0.22 };
const POOL_TOP = 0.12;      // top of the tiled basin
const WATER_Y = 0.128;

/** Lane bottom height along z: a soft start, three calm waves and a flat run-out. */
function laneHeight(z: number, intoPool: boolean): number {
  if (z <= Z_START) return TOP;
  if (z <= Z_RUN) {
    const s = (z - Z_START) / (Z_RUN - Z_START);
    const ease = s - Math.sin(2 * Math.PI * s) / (2 * Math.PI) * 0.3;
    const wave = 0.075 * Math.pow(Math.sin(Math.PI * s), 0.7) * Math.sin(2 * Math.PI * WAVES * s);
    return TOP - (TOP - LOW) * ease + wave;
  }
  const end = intoPool ? POOL_WATER_Y + 0.07 : 0.165;
  const s = Math.min(1, (z - Z_RUN) / (laneEnd(intoPool) - Z_RUN));
  return LOW + (end - LOW) * s * (2 - s);
}

function laneEnd(intoPool: boolean): number {
  return intoPool ? 1.78 : 0.86;
}

type Profile = [number, number][];

/**
 * Sweeps an open cross-section (x across, height above the lane bottom) along
 * the straight lane. The section runs so that its outside is on the right of
 * the direction of travel (bottom-left, up, across the top, down, back).
 */
function strip(profile: Profile, zs: number[], heights: number[], uv?: (j: number, i: number) => [number, number]): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const n = profile.length;
  zs.forEach((z, i) => {
    profile.forEach(([x, h], j) => {
      positions.push(x, heights[i] + h, z);
      uvs.push(...(uv ? uv(j, i) : [j / (n - 1), i / (zs.length - 1)]));
    });
  });
  for (let i = 0; i < zs.length - 1; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** A flat cap closing the band's section at one end (faces +z at the end, -z at the start). */
function endCap(contour: Profile, z: number, y: number, facePlusZ: boolean): THREE.BufferGeometry {
  const pts = contour.map(([x, h]) => new THREE.Vector2(x, h));
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  const positions: number[] = [];
  for (const [a, b, c] of tris) {
    const [p, q, r] = [pts[a], pts[b], pts[c]];
    const area = (q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y);
    const order = (area > 0) === facePlusZ ? [p, q, r] : [p, r, q];
    for (const v of order) positions.push(v.x, y + v.y, z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(0), 2));
  geo.computeVertexNormals();
  return geo;
}

/** The rounded top of an outer wall, from the lane edge out to the outer face. */
function wallTop(edge: number, out: number): Profile {
  const o = edge + out * WALL;
  return [
    [edge, DIP], [edge + out * 0.004, DIP + 0.03], [edge + out * 0.012, DIP + 0.05],
    [edge + out * 0.0225, DIP + 0.056], [o - out * 0.009, DIP + 0.05], [o, DIP + 0.035]
  ];
}

/**
 * The three-lane band: glazed troughs, porcelain ridges and wall tops, outer
 * faces and underside in the lane colour, a porcelain cap at the run-out.
 */
function addLanes(batch: StaticGeometryBatcher, root: THREE.Group, lane: THREE.Material, porcelain: THREE.Material,
  intoPool: boolean): THREE.Curve<THREE.Vector3> {
  const end = laneEnd(intoPool);
  const zs: number[] = [];
  for (let z = Z_HOUSE; z < end - 1e-6; z += 0.024) zs.push(z);
  zs.push(end);
  const heights = zs.map(z => laneHeight(z, intoPool));
  const centres = [-1, 0, 1].map(k => X0 + k * LANE);
  const trough = (cx: number, steps = 12, lift = 0, reach = 1): Profile =>
    Array.from({ length: steps + 1 }, (_, j) => {
      const u = (j / steps * 2 - 1) * reach;
      return [cx + u * TROUGH, DIP * Math.abs(u) ** 3 + lift];
    });
  const ridge = (x: number): Profile => Array.from({ length: 7 }, (_, j) => {
    const a = Math.PI * (1 - j / 6);
    return [x + Math.cos(a) * (LANE / 2 - TROUGH), DIP + Math.sin(a) * 0.014];
  });
  const left = centres[0] - TROUGH, right = centres[2] + TROUGH;
  const outL = left - WALL, outR = right + WALL;
  const leftTop = wallTop(left, -1).reverse();
  const rightTop = wallTop(right, 1);

  for (const cx of centres) batch.add(lane, strip(trough(cx), zs, heights));
  for (const x of [centres[0] + LANE / 2, centres[1] + LANE / 2]) batch.add(porcelain, strip(ridge(x), zs, heights));
  batch.add(porcelain, strip(leftTop, zs, heights));
  batch.add(porcelain, strip(rightTop, zs, heights));
  batch.add(lane, strip([[outL, UNDER], [outL, DIP + 0.035]], zs, heights));
  batch.add(lane, strip([[outR, DIP + 0.035], [outR, UNDER]], zs, heights));
  batch.add(lane, strip([[outR, UNDER], [outL, UNDER]], zs, heights));

  // Porcelain caps: the whole section, at the start inside the house and at the run-out
  const contour: Profile = [[outL, UNDER], ...leftTop];
  centres.forEach((cx, k) => {
    contour.push(...trough(cx).slice(1));
    if (k < 2) contour.push(...ridge(cx + LANE / 2).slice(1));
  });
  contour.push(...rightTop.slice(1), [outR, UNDER]);
  batch.add(porcelain, endCap(contour, end, heights[heights.length - 1], true));
  batch.add(porcelain, endCap(contour, Z_HOUSE, TOP, false));

  // Water running down each lane: one mesh for all three
  const film = mergeGeometries(centres.map(cx => strip(trough(cx, 8, 0.006, 0.8), zs, heights,
    (j, i) => [j / 8, (i / (zs.length - 1)) * (end - Z_HOUSE) / 2])));
  const water = new THREE.Mesh(film, runningWater());
  water.userData.waterSurface = true;
  water.userData.noAO = true;
  root.add(water);

  const path = Array.from({ length: 33 }, (_, i) => {
    const z = Z_HOUSE + 0.04 + (end - Z_HOUSE - 0.04) * i / 32;
    return new THREE.Vector3(X0, laneHeight(z, intoPool) + 0.01, z);
  });
  return new THREE.CatmullRomCurve3(path);
}

/** A slim porcelain post with a pale foot and a rose-gold collar under the band. */
function addPost(batch: StaticGeometryBatcher, porcelain: THREE.Material, x: number, z: number, top: number): void {
  if (top < 0.1) return;
  batch.add(porcelain, new THREE.CylinderGeometry(0.022, 0.03, top, 10), { pos: [x, top / 2, z] });
  batch.add(pastelMaterial(CREAM), new THREE.CylinderGeometry(0.045, 0.055, 0.045, 12), { pos: [x, 0.0225, z] });
  batch.add(moonBrass(), new THREE.CylinderGeometry(0.032, 0.024, 0.016, 10), { pos: [x, top - 0.008, z] });
}

function roundedRect(cx: number, cz: number, hx: number, hz: number, r: number): THREE.Shape {
  // Shape in (x, -z) so that after rotateX(-90°) it lies at +z
  const s = new THREE.Shape();
  const x0 = cx - hx, x1 = cx + hx, y0 = -cz - hz, y1 = -cz + hz;
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0);
  s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r);
  s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1);
  s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r);
  s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

/** The wide pool: white tiles, a mother-of-pearl rim, a rose-gold ladder and two pearl lights. */
function addPool(batch: StaticGeometryBatcher, root: THREE.Group, porcelain: THREE.Material): void {
  const { x, z, hx, hz, r } = POOL;
  const flat = (shape: THREE.Shape, depth: number) =>
    new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2);
  batch.add(poolTileMaterial(), flat(roundedRect(x, z, hx, hz, r), POOL_TOP), { uvScale: 1.65 });
  const inset = 0.085;
  const ring = roundedRect(x, z, hx, hz, r);
  ring.holes.push(roundedRect(x, z, hx - inset, hz - inset, r - inset * 0.7));
  batch.add(nacre(RIM_PEARL), flat(ring, 0.04), { pos: [0, POOL_TOP, 0] });

  const surface = new THREE.ShapeGeometry(roundedRect(x, z, hx - inset + 0.01, hz - inset + 0.01, r - inset * 0.6), 8)
    .rotateX(-Math.PI / 2);
  // The pool shader expects 0..1 across the basin
  const pos = surface.getAttribute('position'), uv = surface.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - x + hx) / (hx * 2), (pos.getZ(i) - z + hz) / (hz * 2));
  }
  const water = new THREE.Mesh(surface, poolWaterMaterial(true));
  water.position.y = WATER_Y;
  water.userData.waterSurface = true;
  water.userData.noAO = true;
  root.add(water);
  root.userData.bubbleEmitter = new THREE.Vector3(x, WATER_Y + 0.02, z + 0.1);

  // Ladder over the front rim
  for (const lx of [-0.56, -0.46]) {
    batch.add(moonBrass(), new THREE.TorusGeometry(0.045, 0.007, 5, 12, Math.PI).rotateY(Math.PI / 2),
      { pos: [lx, POOL_TOP + 0.04, z + hz - inset / 2] });
  }
  // Two pearl lights on porcelain bollards at the front corners
  const glow = calmGlow(WARM_GLOW);
  for (const side of [-1, 1]) {
    const bx = side * 0.92, bz = 1.4;
    batch.add(pastelMaterial(CREAM), new THREE.CylinderGeometry(0.045, 0.052, 0.04, 12), { pos: [bx, 0.02, bz] });
    batch.add(porcelain, new THREE.CylinderGeometry(0.024, 0.03, 0.22, 10), { pos: [bx, 0.15, bz] });
    batch.add(moonBrass(), new THREE.CylinderGeometry(0.03, 0.024, 0.016, 10), { pos: [bx, 0.268, bz] });
    batch.add(glow, new THREE.SphereGeometry(0.045, 12, 8), { pos: [bx, 0.32, bz] });
  }
}

/** A wall with an arched opening down to the floor, drawn in its own plane (x across, y up). */
function archedWall(half: number, height: number, door: number, doorHalf: number, spring: number, rise: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-half, 0);
  s.lineTo(door - doorHalf, 0);
  s.lineTo(door - doorHalf, spring);
  s.absellipse(door, spring, doorHalf, rise, Math.PI, 0, true, 0);
  s.lineTo(door + doorHalf, 0);
  s.lineTo(half, 0);
  s.lineTo(half, height);
  s.lineTo(-half, height);
  s.lineTo(-half, 0);
  return s;
}

/** Start house on its tower: soft corners, arched front and side door, the opal Mondhaus skylight. */
function addStartHouse(batch: StaticGeometryBatcher, wall: THREE.Material): void {
  const width = HOUSE_X1 - HOUSE_X0, cx = (HOUSE_X0 + HOUSE_X1) / 2;
  const cream = pastelMaterial(CREAM);
  const rounded = (size: [number, number, number], radius: number) =>
    new RoundedBoxGeometry(size[0], size[1], size[2], 2, radius);
  // Tower and deck
  batch.add(wall, rounded([width, DECK - 0.03, HOUSE_D], 0.06), { pos: [cx, (DECK - 0.03) / 2, HOUSE_Z] });
  batch.add(cream, new THREE.BoxGeometry(width + 0.03, 0.035, HOUSE_D + 0.03), { pos: [cx, 0.0175, HOUSE_Z] });
  const deckX0 = STAIR_X - STAIR_W / 2 - 0.02;
  batch.add(cream, rounded([HOUSE_X1 + 0.02 - deckX0, 0.05, 0.6], 0.02),
    { pos: [(deckX0 + HOUSE_X1 + 0.02) / 2, DECK - 0.025, HOUSE_Z + 0.025] });

  // Walls: arched front, back, a side wall with a door towards the stair, a plain east wall
  const h = 0.34, t = 0.055;
  const extrude = (shape: THREE.Shape, depth: number) =>
    new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 14 });
  batch.add(wall, extrude(archedWall(width / 2, h, 0, width / 2 - 0.06, 0.17, 0.12), 0.07),
    { pos: [cx, DECK, HOUSE_Z + HOUSE_D / 2 - 0.07] });
  batch.add(wall, rounded([width, h, t], 0.025), { pos: [cx, DECK + h / 2, HOUSE_Z - HOUSE_D / 2 + t / 2] });
  batch.add(wall, rounded([t, h, HOUSE_D], 0.025), { pos: [HOUSE_X1 - t / 2, DECK + h / 2, HOUSE_Z] });
  // Rotated a quarter turn: the shape's x runs towards -z, the door sits at the front
  batch.add(wall, extrude(archedWall(HOUSE_D / 2, h, -0.13, 0.065, 0.16, 0.07), t),
    { pos: [HOUSE_X0, DECK, HOUSE_Z], rot: [0, Math.PI / 2, 0] });

  // Roof slab with soft corners, the opal skylight and a fine open rose-gold orbit
  const roofY = DECK + h + 0.03;
  batch.add(cream, rounded([width + 0.1, 0.06, HOUSE_D + 0.08], 0.026), { pos: [cx, roofY, HOUSE_Z] });
  const top = roofY + 0.03;
  batch.add(moonBrass(), new THREE.CylinderGeometry(0.165, 0.176, 0.026, 32), { pos: [cx, top + 0.013, HOUSE_Z] });
  batch.add(stationRose(), new THREE.SphereGeometry(0.157, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    { pos: [cx, top + 0.026, HOUSE_Z], scale: [1, 0.44, 1] });
  batch.add(moonBrass(), new THREE.TorusGeometry(0.212, 0.007, 5, 36, Math.PI * 1.55),
    { pos: [cx, top + 0.01, HOUSE_Z], rot: [-Math.PI / 2, 0, 0.6] });

  // A pearl lamp hangs inside; two narrow lit slits in the tower's stair side
  // (just behind the arched front, so it shows above the lanes)
  batch.add(moonBrass(), new THREE.CylinderGeometry(0.004, 0.004, 0.08, 5), { pos: [X0, DECK + h - 0.04, HOUSE_Z + 0.1] });
  const glow = calmGlow(WARM_GLOW);
  batch.add(glow, new THREE.SphereGeometry(0.045, 14, 10), { pos: [X0, DECK + h - 0.115, HOUSE_Z + 0.1] });
  for (const z of [HOUSE_Z - 0.1, HOUSE_Z + 0.08]) {
    batch.add(glow, rounded([0.012, 0.26, 0.05], 0.005), { pos: [HOUSE_X0 - 0.002, 0.78, z] });
  }
}

/** A straight stair up the west side, porcelain treads on lane-coloured stringers, rose-gold rails. */
function addStair(batch: StaticGeometryBatcher, lane: THREE.Material, porcelain: THREE.Material): void {
  const steps = 11;
  const run = (STAIR_FOOT - STAIR_TOP) / steps, rise = DECK / steps;
  const tread = pastelMaterial(CREAM);
  for (let i = 1; i <= steps; i++) {
    batch.add(tread, new THREE.BoxGeometry(STAIR_W - 0.03, 0.026, run + 0.012),
      { pos: [STAIR_X, i * rise - 0.013, STAIR_FOOT - (i - 0.5) * run] });
  }
  const length = Math.hypot(STAIR_FOOT - STAIR_TOP, DECK);
  const angle = Math.atan2(DECK, STAIR_FOOT - STAIR_TOP);
  const midZ = (STAIR_FOOT + STAIR_TOP) / 2;
  for (const side of [-1, 1]) {
    const x = STAIR_X + side * (STAIR_W / 2 - 0.012);
    batch.add(lane, new THREE.BoxGeometry(0.026, 0.075, length + 0.04), { pos: [x, DECK / 2 - 0.02, midZ], rot: [angle, 0, 0] });
    // Hand rail with posts at the foot and the top, on along the landing for the outer side
    const foot = new THREE.Vector3(x, 0.24, STAIR_FOOT - run * 0.5);
    const head = new THREE.Vector3(x, DECK + 0.24, STAIR_TOP + run * 0.3);
    beam(batch, moonBrass(), foot, head, 0.007, 6);
    for (const p of [foot, head]) beam(batch, moonBrass(), new THREE.Vector3(p.x, p.y - 0.24, p.z), p, 0.006, 6);
    batch.add(moonBrass(), new THREE.SphereGeometry(0.012, 8, 6), { pos: foot.toArray() });
  }
  // Landing rail along the outer edge and the back of the deck
  const x = STAIR_X - STAIR_W / 2 + 0.012, y = DECK + 0.24, back = HOUSE_Z - HOUSE_D / 2 + 0.02;
  beam(batch, moonBrass(), new THREE.Vector3(x, y, STAIR_TOP + 0.03), new THREE.Vector3(x, y, back), 0.007, 6);
  beam(batch, moonBrass(), new THREE.Vector3(x, y, back), new THREE.Vector3(HOUSE_X0, y, back), 0.007, 6);
  beam(batch, moonBrass(), new THREE.Vector3(x, DECK, back), new THREE.Vector3(x, y, back), 0.006, 6);
  // A slim post carries the landing's outer corner
  addPost(batch, porcelain, x + 0.01, back + 0.01, DECK - 0.05);
}

/** Whether a swimming pool adjoins the local south edge: then the lanes run on into it. */
function poolAhead(ctx?: AdjacencyContext): boolean {
  return Boolean(ctx?.poolMask && ctx.poolMask & (1 << ((2 + ctx.rotation) % 4)));
}

export function buildPorcelainWaveSlides(seed: number, _level = 1, ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const style = waveSlidePalette(seed);
  const lane = style.nacre ? nacre(style.lane) : satin(style.lane);
  const porcelain = satin(PORCELAIN);
  const wall = shadeLiftedPastel(style.wall, style.nacre ? 0.22 : 0.16);
  const intoPool = poolAhead(ctx);

  const path = addLanes(batch, root, lane, porcelain, intoPool);
  root.userData.slidePath = { object: root, curve: path };
  // Posts under both outer edges where the band runs high
  const edge = 1.5 * LANE - (LANE / 2 - TROUGH) + WALL - 0.03;
  for (const z of [-0.6, -0.16, 0.28]) {
    for (const side of [-1, 1]) addPost(batch, porcelain, X0 + side * edge, z, laneHeight(z, intoPool) + UNDER);
  }
  addStartHouse(batch, wall);
  addStair(batch, lane, porcelain);
  if (!intoPool) addPool(batch, root, porcelain);
  batch.flushInto(root);

  root.userData.bounceColor = (wall as THREE.MeshStandardMaterial).color;
  root.userData.nightLightOffset = new THREE.Vector3(X0, DECK + 0.2, HOUSE_Z);
  root.userData.nightLightColor = 0xffd9b4;
  root.userData.nightLightPriority = 1;

  if (intoPool) {
    const splashes = [-1, 0, 1].map(k => addSplash(root, X0 + k * LANE, 1.82));
    root.userData.animateRide = (t: number) => splashes.forEach(s => s(t));
    root.userData.animateRide(0);
  }
  return root;
}

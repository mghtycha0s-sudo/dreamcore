import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { moonPalette } from '../moonHouse';
import { moonBrass } from '../stationArchitecture';
import { CREAM, beam, box, roofTone, stucco, sweepBox } from './builtKit';
import { calmGlow, satin } from './mysticKit';

/*
 * Kindheitsgarten (`park_playground`, design `garden`): a playground as one
 * remembers it from childhood, drawn in the soft language of the Mondhaus.
 * Seen from afar: a little play tower with a round dome and a wavy slide, a
 * swing frame, a seesaw, a round sandpit and a roundabout on a pale rounded
 * floor inside a low curb. Up close: a spring duck that bobs, a sand castle,
 * a bucket and a spade, a trail of small footprints in the sand that stops in
 * the middle, and on the dome a tiny rose-gold crescent as a weather vane.
 * The only moon on the whole playground.
 *
 * Colours: the twelve Mondhaus palettes kept light (frames in the roof colour,
 * slide and dome in the wall colour drawn towards the roof colour, toys in the
 * roof colours of two neighbouring palettes, as a real playground mixes
 * colours; every tone lifted to at least a pastel lightness and a little
 * saturation), then Perlmutt. A click moves on by one.
 */

const SAND = 0xf3dcb4;
const SAND_PRINT = 0xe2c393;
const PEARL = 12;

interface GardenStyle {
  frame: number; pale: number; floor: number; curb: number; slide: number; dome: number;
  toyA: number; toyB: number; pearl: boolean;
}

export function gardenStyle(seed: number): GardenStyle {
  const i = ((Math.trunc(seed) % 13) + 13) % 13;
  if (i === PEARL) {
    return {
      frame: 0xf3e6e2, pale: 0xf8efe8, floor: 0xf4ebe6, curb: 0xeedfdc, slide: 0xf0d4df, dome: 0xc8b0d8,
      toyA: 0xf2d9e1, toyB: 0xd9c8e8, pearl: true
    };
  }
  const p = moonPalette(i), a = moonPalette(i + 4), b = moonPalette(i + 8);
  // Never darker than a pastel (Mitternacht is lifted), never quite grey (Vanille gets a warm tint)
  const tone = (c: number, minL: number, minS: number) => {
    const hsl = { h: 0, s: 0, l: 0 };
    new THREE.Color(c).getHSL(hsl);
    return new THREE.Color().setHSL(hsl.h, Math.max(hsl.s, minS), Math.max(hsl.l, minL)).getHex();
  };
  const mid = new THREE.Color(p.wall).lerp(new THREE.Color(p.roof), 0.3).getHex();
  const frame = tone(p.roof, 0.74, 0.3);
  return {
    frame, pale: roofTone(frame, 0.45), floor: roofTone(frame, 0.62), curb: roofTone(frame, 0.2),
    slide: tone(mid, 0.68, 0.5), dome: tone(mid, 0.68, 0.5), toyA: tone(a.roof, 0.74, 0.45), toyB: tone(b.roof, 0.74, 0.45), pearl: false
  };
}

const nacreCache = new Map<number, THREE.MeshPhysicalMaterial>();
function nacre(color: number): THREE.MeshPhysicalMaterial {
  let material = nacreCache.get(color);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.5, iridescence: 0.75, iridescenceIOR: 1.35, iridescenceThicknessRange: [200, 520],
      sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xf4dcef)
    });
    nacreCache.set(color, material);
  }
  return material;
}

function roundedRect(w: number, d: number, r: number): THREE.Shape {
  const x = w / 2, y = d / 2;
  const s = new THREE.Shape();
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/** A flat rounded slab lying on y = 0 … h. */
function roundedPlate(w: number, d: number, r: number, h: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(roundedRect(w, d, r), { depth: h, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** The curb's centre line: a rounded square, open in the middle of the south side. */
function curbPath(half: number, radius: number, gap: number): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  const line = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.08));
    for (let i = 0; i < n; i++) pts.push(new THREE.Vector3(x0 + (x1 - x0) * i / n, 0, z0 + (z1 - z0) * i / n));
  };
  const arc = (cx: number, cz: number, a0: number, a1: number) => {
    for (let i = 0; i < 8; i++) {
      const a = a0 + (a1 - a0) * i / 8;
      pts.push(new THREE.Vector3(cx + Math.cos(a) * radius, 0, cz + Math.sin(a) * radius));
    }
  };
  const c = half - radius;
  line(gap, half, c, half);
  arc(c, c, Math.PI / 2, 0);
  line(half, c, half, -c);
  arc(c, -c, 0, -Math.PI / 2);
  line(c, -half, -c, -half);
  arc(-c, -c, -Math.PI / 2, -Math.PI);
  line(-half, -c, -half, c);
  arc(-c, c, Math.PI, Math.PI / 2);
  line(-c, half, -gap, half);
  pts.push(new THREE.Vector3(-gap, 0, half));
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

/** A thin crescent, upright in the xy plane, centred on the origin. */
function crescent(radius: number, offset: number, depth: number): THREE.BufferGeometry {
  const y = Math.sqrt(radius * radius - offset * offset / 4);
  const outer = Math.atan2(y, offset / 2);
  const inner = Math.atan2(y, -offset / 2);
  const s = new THREE.Shape();
  s.absarc(0, 0, radius, outer, Math.PI * 2 - outer, false);
  s.absarc(offset, 0, radius, Math.PI * 2 - inner, inner, true);
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function post(b: StaticGeometryBatcher, mat: THREE.Material, x: number, z: number, y0: number, y1: number, r: number): void {
  b.add(mat, new THREE.CylinderGeometry(r, r, y1 - y0, 10), { pos: [x, (y0 + y1) / 2, z] });
}

export function buildDreamPlayground(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const style = gardenStyle(seed);
  const frame = stucco(style.frame), pale = stucco(style.pale), cream = stucco(CREAM);
  const slideMat = style.pearl ? nacre(style.slide) : satin(style.slide);
  const domeMat = style.pearl ? nacre(style.dome) : stucco(style.dome);
  const cap = style.pearl ? nacre(0xf6e6ea) : cream;
  const toyA = satin(style.toyA), toyB = satin(style.toyB);
  const brass = moonBrass();
  const sand = stucco(SAND), print = stucco(SAND_PRINT);
  const glow = calmGlow(style.pearl ? 0xffe4ec : 0xffe2b8);
  const b = new StaticGeometryBatcher();

  // Soft rounded floor inside a low curb, open in the middle of the south side
  b.add(stucco(style.floor), roundedPlate(1.82, 1.82, 0.24, 0.02), {});
  const ring = curbPath(0.92, 0.22, 0.26);
  b.add(stucco(style.curb), sweepBox(ring, 0.06, 0.055, 180, false), { pos: [0, 0.028, 0] });
  b.add(cap, sweepBox(ring, 0.074, 0.014, 180, false), { pos: [0, 0.062, 0] });
  // Two gate posts with rose-gold balls
  for (const s of [-1, 1]) {
    post(b, frame, s * 0.29, 0.92, 0, 0.14, 0.032);
    b.add(brass, new THREE.SphereGeometry(0.03, 12, 8), { pos: [s * 0.29, 0.165, 0.92] });
  }

  // Play tower (north-west): four round posts, a rounded deck, parapets with a
  // round window, a dome with a tiny crescent vane; ladder west, slide south
  const tx = -0.52, tz = -0.5, deckY = 0.34, half = 0.16;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(b, frame, tx + sx * half, tz + sz * half, 0.02, 0.63, 0.024);
  b.add(cream, roundedPlate(half * 2 + 0.08, half * 2 + 0.08, 0.06, 0.03), { pos: [tx, deckY - 0.015, tz] });
  const panel = (w: number, x: number, z: number, rotY: number) => {
    box(b, pale, [w, 0.12, 0.024], [x, deckY + 0.075, z], rotY);
    const rail = new THREE.CylinderGeometry(0.014, 0.014, w + 0.02, 8);
    rail.rotateZ(Math.PI / 2);
    b.add(cap, rail, { pos: [x, deckY + 0.14, z], rot: [0, rotY, 0] });
  };
  panel(half * 2, tx, tz - half, 0);
  panel(half * 2, tx + half, tz, Math.PI / 2);
  panel(0.09, tx - half, tz - half + 0.045, Math.PI / 2);
  panel(0.09, tx - half, tz + half - 0.045, Math.PI / 2);
  // Round window in the north parapet, softly lit at night
  const porthole = new THREE.TorusGeometry(0.038, 0.009, 6, 18);
  b.add(brass, porthole, { pos: [tx, deckY + 0.075, tz - half - 0.014] });
  b.add(glow, new THREE.CircleGeometry(0.031, 16), { pos: [tx, deckY + 0.075, tz - half - 0.013], rot: [0, Math.PI, 0] });
  // Dome on a cream band
  b.add(cream, new THREE.CylinderGeometry(half + 0.06, half + 0.06, 0.03, 20), { pos: [tx, 0.645, tz] });
  b.add(domeMat, new THREE.SphereGeometry(half + 0.06, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), { pos: [tx, 0.66, tz], scale: [1, 0.72, 1] });
  // The one moon on the playground: a little crescent vane on the dome
  const vaneY = 0.66 + (half + 0.06) * 0.72;
  post(b, brass, tx, tz, vaneY - 0.01, vaneY + 0.07, 0.006);
  b.add(brass, crescent(0.04, 0.026, 0.01), { pos: [tx, vaneY + 0.11, tz], rot: [0, Math.PI / 4, 0.5] });
  // Ladder on the west side
  for (const sz of [-1, 1]) {
    beam(b, frame, new THREE.Vector3(tx - half - 0.12, 0.02, tz + sz * 0.06), new THREE.Vector3(tx - half - 0.01, deckY + 0.03, tz + sz * 0.06), 0.013, 8);
  }
  for (let k = 1; k <= 4; k++) {
    const f = k / 5;
    const rung = new THREE.CylinderGeometry(0.009, 0.009, 0.13, 6);
    rung.rotateX(Math.PI / 2);
    b.add(cap, rung, { pos: [tx - half - 0.12 + 0.11 * f, 0.02 + (deckY + 0.01) * f, tz] });
  }
  // Wavy slide: a glazed chute with two low waves and side rails
  const slide = new THREE.CatmullRomCurve3([
    new THREE.Vector3(tx, deckY + 0.01, tz + half),
    new THREE.Vector3(tx + 0.01, deckY - 0.06, tz + half + 0.11),
    new THREE.Vector3(tx + 0.03, 0.21, tz + half + 0.27),
    new THREE.Vector3(tx + 0.05, 0.2, tz + half + 0.33),
    new THREE.Vector3(tx + 0.07, 0.12, tz + half + 0.45),
    new THREE.Vector3(tx + 0.09, 0.115, tz + half + 0.5),
    new THREE.Vector3(tx + 0.11, 0.06, tz + half + 0.6),
    new THREE.Vector3(tx + 0.13, 0.05, tz + half + 0.68)
  ], false, 'centripetal');
  b.add(slideMat, sweepBox(slide, 0.16, 0.024, 60, false), {});
  for (const side of [-1, 1]) {
    const rail = new THREE.CatmullRomCurve3(slide.getSpacedPoints(30).map((p, i, all) => {
      const t = slide.getTangentAt(Math.min(1, i / (all.length - 1)));
      const r = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
      return p.clone().addScaledVector(r, side * 0.082).setY(p.y + 0.028);
    }));
    b.add(slideMat, sweepBox(rail, 0.016, 0.05, 60, false), {});
  }
  for (const f of [0.45, 0.76]) {
    const p = slide.getPointAt(f);
    post(b, frame, p.x, p.z, 0.02, p.y - 0.012, 0.016);
  }

  // Swing frame (north-east): two A-frames of round posts and a round top beam
  const sx0 = 0.2, sx1 = 0.84, sz = -0.5, topY = 0.52;
  for (const x of [sx0, sx1]) {
    for (const dz of [-0.18, 0.18]) {
      beam(b, frame, new THREE.Vector3(x, 0.02, sz + dz), new THREE.Vector3(x, topY, sz), 0.02, 8);
      b.add(cream, new THREE.CylinderGeometry(0.03, 0.03, 0.02, 10), { pos: [x, 0.01, sz + dz] });
    }
  }
  const top = new THREE.CylinderGeometry(0.02, 0.02, sx1 - sx0 + 0.06, 10);
  top.rotateZ(Math.PI / 2);
  b.add(frame, top, { pos: [(sx0 + sx1) / 2, topY + 0.01, sz] });
  for (const x of [sx0 - 0.035, sx1 + 0.035]) b.add(brass, new THREE.SphereGeometry(0.024, 10, 8), { pos: [x, topY + 0.01, sz] });

  // Round sandpit (south-east): a soft rim, sand, a sand castle, a bucket and
  // a spade, and a trail of small footprints that stops in the middle
  const bx = 0.56, bz = 0.5, br = 0.28;
  b.add(sand, new THREE.CylinderGeometry(br, br, 0.035, 28), { pos: [bx, 0.035, bz] });
  const rim = new THREE.TorusGeometry(br + 0.01, 0.028, 8, 36);
  rim.rotateX(Math.PI / 2);
  b.add(cap, rim, { pos: [bx, 0.05, bz] });
  // Sand castle
  b.add(sand, new THREE.CylinderGeometry(0.06, 0.07, 0.05, 12), { pos: [bx + 0.06, 0.077, bz - 0.08] });
  for (const [dx, dz] of [[0.02, -0.12], [0.11, -0.05], [0.03, -0.02]]) {
    b.add(sand, new THREE.CylinderGeometry(0.018, 0.02, 0.06, 8), { pos: [bx + dx, 0.11, bz + dz] });
    b.add(sand, new THREE.ConeGeometry(0.022, 0.03, 8), { pos: [bx + dx, 0.155, bz + dz] });
  }
  b.add(toyA, new THREE.CylinderGeometry(0.034, 0.025, 0.05, 12), { pos: [bx - 0.12, 0.077, bz + 0.12] });
  const handle = new THREE.TorusGeometry(0.03, 0.004, 4, 12, Math.PI);
  b.add(cap, handle, { pos: [bx - 0.12, 0.1, bz + 0.12] });
  box(b, toyB, [0.012, 0.01, 0.1], [bx - 0.02, 0.058, bz + 0.17], 0.6);
  box(b, toyB, [0.035, 0.008, 0.035], [bx - 0.05, 0.058, bz + 0.21], 0.6);
  // Footprints: from the west rim towards the middle, then nothing
  for (let k = 0; k < 4; k++) {
    const t = k / 3;
    const x = bx - br + 0.06 + t * 0.17, z = bz + 0.02 + (k % 2 ? 0.025 : -0.025);
    b.add(print, new THREE.CircleGeometry(0.016, 10), { pos: [x, 0.0535, z], rot: [-Math.PI / 2, 0, 0], scale: [1.5, 1, 1] });
  }

  // Benches on the east and west edges, facing in
  const benches: [number, number][] = [[0.82, -0.04], [-0.82, 0.12]];
  for (const [x, z] of benches) {
    const side = Math.sign(x);
    box(b, pale, [0.1, 0.07, 0.32], [x, 0.035, z]);
    b.add(toyB, roundedPlate(0.12, 0.34, 0.03, 0.016), { pos: [x, 0.07, z] });
    box(b, frame, [0.022, 0.12, 0.32], [x + side * 0.055, 0.14, z]);
  }

  // Lantern by the gate
  const lx = 0.4, lz = 0.84;
  post(b, frame, lx, lz, 0.02, 0.5, 0.016);
  b.add(cream, new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12), { pos: [lx, 0.02, lz] });
  b.add(glow, new THREE.SphereGeometry(0.042, 14, 10), { pos: [lx, 0.54, lz] });
  b.add(brass, new THREE.SphereGeometry(0.03, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), { pos: [lx, 0.575, lz], scale: [1.2, 0.6, 1.2] });
  b.flushInto(root);

  // Swings: a seat on two chains, hinged at the top beam
  const swings = [0.36, 0.68].map((x, i) => {
    const swing = new THREE.Group();
    swing.position.set(x, topY, sz);
    const parts = new StaticGeometryBatcher();
    for (const dx of [-0.055, 0.055]) {
      parts.add(cap, new THREE.CylinderGeometry(0.005, 0.005, topY - 0.15, 5), { pos: [dx, -(topY - 0.15) / 2, 0] });
    }
    parts.add(i ? toyB : toyA, roundedPlate(0.15, 0.07, 0.025, 0.022), { pos: [0, -(topY - 0.13), 0] });
    parts.flushInto(swing);
    root.add(swing);
    addSeat(root, { object: swing, local: new THREE.Vector3(0, -(topY - 0.13) + 0.035, 0), face: new THREE.Vector3(0, 0, 1), pose: 'ride', label: 'Schaukel' });
    return swing;
  });

  // Seesaw (south-west): a round pivot and a glazed plank with handles
  const wx = -0.55, wz = 0.68;
  const pivotGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.08, 14, 1, false, 0, Math.PI);
  pivotGeo.rotateX(Math.PI / 2);
  pivotGeo.rotateZ(-Math.PI / 2);
  const pivot = new StaticGeometryBatcher();
  pivot.add(pale, pivotGeo, { pos: [wx, 0.02, wz] });
  box(pivot, cream, [0.2, 0.02, 0.12], [wx, 0.01, wz]);
  pivot.flushInto(root);
  const plank = new THREE.Group();
  plank.position.set(wx, 0.1, wz);
  const plankParts = new StaticGeometryBatcher();
  plankParts.add(slideMat, roundedPlate(0.64, 0.085, 0.035, 0.024), { pos: [0, -0.012, 0] });
  for (const s of [-1, 1]) {
    plankParts.add(s > 0 ? toyA : toyB, roundedPlate(0.11, 0.095, 0.03, 0.02), { pos: [s * 0.24, 0.012, 0] });
    beam(plankParts, brass, new THREE.Vector3(s * 0.16, 0.01, 0), new THREE.Vector3(s * 0.16, 0.1, 0), 0.007, 6);
    const grip = new THREE.CylinderGeometry(0.007, 0.007, 0.08, 6);
    grip.rotateX(Math.PI / 2);
    plankParts.add(brass, grip, { pos: [s * 0.16, 0.1, 0] });
  }
  plankParts.flushInto(plank);
  root.add(plank);
  for (const s of [-1, 1]) {
    addSeat(root, { object: plank, local: new THREE.Vector3(s * 0.24, 0.04, 0), face: new THREE.Vector3(-s, 0, 0), pose: 'ride', label: 'Wippe' });
  }

  // Roundabout (south, middle): a disc in two toy colours, a centre post and a
  // round handrail on four spokes, turning slowly
  const rx = -0.02, rz = 0.4;
  const hub = new StaticGeometryBatcher();
  hub.add(cream, new THREE.CylinderGeometry(0.06, 0.07, 0.03, 14), { pos: [rx, 0.015, rz] });
  hub.flushInto(root);
  const roundabout = new THREE.Group();
  roundabout.position.set(rx, 0.03, rz);
  const rParts = new StaticGeometryBatcher();
  for (let q = 0; q < 4; q++) {
    rParts.add(q % 2 ? toyA : toyB, new THREE.CylinderGeometry(0.19, 0.19, 0.03, 8, 1, false, q * Math.PI / 2, Math.PI / 2), { pos: [0, 0.015, 0] });
  }
  rParts.add(cap, new THREE.TorusGeometry(0.19, 0.008, 6, 32).rotateX(Math.PI / 2), { pos: [0, 0.03, 0] });
  rParts.add(pale, new THREE.CylinderGeometry(0.018, 0.022, 0.14, 10), { pos: [0, 0.1, 0] });
  rParts.add(brass, new THREE.TorusGeometry(0.12, 0.008, 6, 28).rotateX(Math.PI / 2), { pos: [0, 0.14, 0] });
  for (let q = 0; q < 4; q++) {
    const a = q * Math.PI / 2 + Math.PI / 4;
    beam(rParts, brass, new THREE.Vector3(0, 0.14, 0), new THREE.Vector3(Math.cos(a) * 0.12, 0.14, Math.sin(a) * 0.12), 0.006, 6);
    beam(rParts, brass, new THREE.Vector3(Math.cos(a) * 0.12, 0.03, Math.sin(a) * 0.12), new THREE.Vector3(Math.cos(a) * 0.12, 0.14, Math.sin(a) * 0.12), 0.006, 6);
  }
  rParts.flushInto(roundabout);
  root.add(roundabout);
  for (const a of [0, Math.PI]) {
    const at = new THREE.Vector3(Math.cos(a) * 0.15, 0.035, Math.sin(a) * 0.15);
    addSeat(root, { object: roundabout, local: at, face: at.clone().setY(0).negate().normalize(), pose: 'ride', label: 'Drehscheibe' });
  }

  // Spring duck (middle north): a round body on a coiled spring, bobbing
  const dx = 0.03, dz = -0.12;
  const springBase = new StaticGeometryBatcher();
  springBase.add(cream, new THREE.CylinderGeometry(0.05, 0.055, 0.02, 12), { pos: [dx, 0.01, dz] });
  const coil: THREE.Vector3[] = [];
  for (let k = 0; k <= 48; k++) {
    const a = k / 48 * Math.PI * 2 * 4;
    coil.push(new THREE.Vector3(dx + Math.cos(a) * 0.026, 0.02 + k / 48 * 0.1, dz + Math.sin(a) * 0.026));
  }
  springBase.add(frame, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 96, 0.006, 5, false), {});
  springBase.flushInto(root);
  const duck = new THREE.Group();
  duck.position.set(dx, 0.12, dz);
  const dParts = new StaticGeometryBatcher();
  dParts.add(toyA, new THREE.SphereGeometry(0.06, 16, 12), { pos: [0, 0.05, 0], scale: [0.8, 0.75, 1.25] });
  dParts.add(toyA, new THREE.SphereGeometry(0.04, 14, 10), { pos: [0, 0.12, -0.06] });
  dParts.add(toyA, new THREE.ConeGeometry(0.03, 0.05, 10), { pos: [0, 0.07, 0.075], rot: [-1.1, 0, 0] });
  dParts.add(toyB, new THREE.ConeGeometry(0.016, 0.04, 10), { pos: [0, 0.115, -0.11], rot: [-Math.PI / 2, 0, 0] });
  for (const s of [-1, 1]) dParts.add(stucco(0x4a4060), new THREE.SphereGeometry(0.006, 6, 4), { pos: [s * 0.026, 0.13, -0.085] });
  const grip = new THREE.CylinderGeometry(0.006, 0.006, 0.1, 6);
  grip.rotateZ(Math.PI / 2);
  dParts.add(brass, grip, { pos: [0, 0.14, -0.035] });
  dParts.flushInto(duck);
  root.add(duck);
  addSeat(root, { object: duck, local: new THREE.Vector3(0, 0.09, 0.01), face: new THREE.Vector3(0, 0, -1), pose: 'ride', label: 'Federente' });

  // Bench seats: walk there and sit
  for (const [x, z] of benches) {
    const side = Math.sign(x);
    for (const d of [-0.08, 0.08]) {
      addSeat(root, { object: root, local: new THREE.Vector3(x - side * 0.01, 0.086, z + d), face: new THREE.Vector3(-side, 0, 0), pose: 'sit' });
    }
  }

  root.userData.nightLightOffset = new THREE.Vector3(lx, 0.54, lz);
  root.userData.nightLightColor = style.pearl ? 0xffd8e4 : 0xffd9a8;
  root.userData.nightLightPriority = 0.6;

  const phase = (Math.abs(Math.trunc(seed)) % 10) * 0.7;
  root.userData.animateRide = (elapsed: number) => {
    swings.forEach((swing, i) => { swing.rotation.x = Math.sin(elapsed * 1.9 + phase + i * 1.4) * 0.32; });
    plank.rotation.z = Math.sin(elapsed * 0.9 + phase) * 0.16;
    roundabout.rotation.y = elapsed * 0.45 + phase;
    duck.rotation.x = Math.sin(elapsed * 2.3 + phase) * 0.14;
    duck.rotation.z = Math.sin(elapsed * 1.7 + phase) * 0.06;
  };
  root.userData.animateRide(0);
  return root;
}

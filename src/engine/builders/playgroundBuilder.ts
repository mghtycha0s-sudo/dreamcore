import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { addSeat } from '../seats';
import { StaticGeometryBatcher } from './buildingBuilders';
import { calmGlow } from './surreal/mysticKit';
import {
  BUILT_STYLES, CREAM, beam, box, pillar, ribbedTower, roofTone, stripedCone, stucco, sweepBox
} from './surreal/builtKit';

/*
 * Traum-Spielplatz (`park_playground`, 2×2): a small playground built like
 * the city's houses and rides, matte stucco in the house colours with cream
 * edges. A low curb around a soft floor (open to the south), a climbing
 * tower like a little house with a striped tent roof, a ladder and a curved
 * slide, a swing frame on ribbed posts with two gently swinging seats, a
 * seesaw that rocks slowly, a sandbox with a bucket and a sand hill, two
 * benches and a lantern. Träumer sit on the swings, the seesaw and the
 * benches. Three looks in the variant cycle.
 */

const SAND = 0xf3dcb4;

export function buildPlayground(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const style = BUILT_STYLES[seed % BUILT_STYLES.length];
  const wall = stucco(style.wall), deep = stucco(style.deep), cream = stucco(CREAM);
  const roof = stucco(roofTone(style.wall)), accent = stucco(style.accent);
  const light = calmGlow(0xfff0d6);
  const b = new StaticGeometryBatcher();

  // Soft sage floor (like the roof-garden beds) and a low curb with a cream cap, open in the middle of the south side
  box(b, stucco(0xc6d0b6), [1.84, 0.02, 1.84], [0, 0.01, 0]);
  const curb = (size: [number, number], x: number, z: number) => {
    box(b, wall, [size[0], 0.05, size[1]], [x, 0.025, z]);
    box(b, cream, [size[0] + 0.012, 0.012, size[1] + 0.012], [x, 0.056, z]);
  };
  curb([1.92, 0.06], 0, -0.93);
  curb([0.06, 1.92], -0.93, 0);
  curb([0.06, 1.92], 0.93, 0);
  curb([0.72, 0.06], -0.6, 0.93);
  curb([0.72, 0.06], 0.6, 0.93);

  // Climbing tower (north-west): four posts, a deck, a low parapet with a
  // round window, a striped tent roof; a ladder on the west, a slide south
  const tx = -0.52, tz = -0.5, deckY = 0.32, half = 0.17;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) pillar(b, style.wall, tx + sx * half, tz + sz * half, 0.02, 0.62, 0.04);
  }
  box(b, cream, [half * 2 + 0.06, 0.03, half * 2 + 0.06], [tx, deckY, tz]);
  box(b, wall, [half * 2, 0.11, 0.025], [tx, deckY + 0.07, tz - half]);
  box(b, wall, [0.025, 0.11, half * 2], [tx + half, deckY + 0.07, tz]);
  box(b, accent, [half * 2, 0.11, 0.025], [tx, deckY + 0.07, tz + half - 0.001]);
  box(b, cream, [half * 2 + 0.03, 0.015, 0.04], [tx, deckY + 0.13, tz - half]);
  box(b, cream, [0.04, 0.015, half * 2 + 0.03], [tx + half, deckY + 0.13, tz]);
  b.add(stucco(0x3a3350), new THREE.CircleGeometry(0.035, 14), { pos: [tx, deckY + 0.07, tz - half - 0.014], rot: [0, Math.PI, 0] });
  stripedCone(b, accent, cream, 0.29, 0.02, 0.2, 0.62, 8, tx, tz);
  b.add(cream, new THREE.SphereGeometry(0.025, 8, 6), { pos: [tx, 0.84, tz] });
  // Ladder on the west side
  for (const sz of [-1, 1]) {
    beam(b, cream, new THREE.Vector3(tx - half - 0.1, 0.02, tz + sz * 0.07), new THREE.Vector3(tx - half - 0.01, deckY + 0.02, tz + sz * 0.07), 0.012);
  }
  for (let k = 1; k <= 4; k++) {
    const f = k / 5;
    box(b, deep, [0.016, 0.016, 0.14], [tx - half - 0.1 + 0.09 * f, 0.02 + deckY * f, tz]);
  }
  // Slide: a curved chute with side rails from the south edge of the deck
  const slide = new THREE.CatmullRomCurve3([
    new THREE.Vector3(tx, deckY + 0.01, tz + half),
    new THREE.Vector3(tx + 0.02, deckY - 0.08, tz + half + 0.15),
    new THREE.Vector3(tx + 0.1, 0.12, tz + half + 0.42),
    new THREE.Vector3(tx + 0.2, 0.05, tz + half + 0.62),
    new THREE.Vector3(tx + 0.25, 0.045, tz + half + 0.72)
  ]);
  b.add(deep, sweepBox(slide, 0.13, 0.025, 40, false), {});
  for (const side of [-1, 1]) {
    const rail = new THREE.CatmullRomCurve3(slide.getPoints(24).map((p, i, all) => {
      const t = slide.getTangentAt(Math.min(1, i / (all.length - 1)));
      const r = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
      return p.clone().addScaledVector(r, side * 0.07).setY(p.y + 0.025);
    }));
    b.add(cream, sweepBox(rail, 0.018, 0.04, 40, false), {});
  }
  for (const f of [0.45, 0.75]) {
    const p = slide.getPointAt(f);
    pillar(b, style.wall, p.x, p.z, 0.02, p.y - 0.015, 0.03);
  }

  // Swing frame (north-east): two A-frames of ribbed posts and a top beam
  const sx0 = 0.2, sx1 = 0.84, sz = -0.5, topY = 0.5;
  for (const x of [sx0, sx1]) {
    for (const dz of [-0.16, 0.16]) {
      beam(b, wall, new THREE.Vector3(x, 0.02, sz + dz), new THREE.Vector3(x, topY, sz), 0.022);
    }
    ribbedTower(b, style.wall, x, sz, topY - 0.06, 0.08, 0.03, 0);
  }
  const top = new THREE.CylinderGeometry(0.022, 0.022, sx1 - sx0 + 0.06, 10);
  top.rotateZ(Math.PI / 2);
  b.add(cream, top, { pos: [(sx0 + sx1) / 2, topY + 0.03, sz] });

  // Sandbox (south-east): cream frame, sand, a little hill, a bucket and a spade
  const bx = 0.48, bz = 0.42;
  box(b, stucco(SAND), [0.56, 0.035, 0.56], [bx, 0.035, bz]);
  for (const [w, d, x, z] of [[0.64, 0.05, 0, -0.3], [0.64, 0.05, 0, 0.3], [0.05, 0.56, -0.3, 0], [0.05, 0.56, 0.3, 0]]) {
    box(b, cream, [w, 0.07, d], [bx + x, 0.035, bz + z]);
  }
  b.add(stucco(SAND), new THREE.SphereGeometry(0.12, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), { pos: [bx - 0.08, 0.05, bz - 0.05], scale: [1, 0.55, 1] });
  b.add(accent, new THREE.CylinderGeometry(0.035, 0.026, 0.05, 12), { pos: [bx + 0.12, 0.078, bz + 0.1] });
  box(b, deep, [0.012, 0.012, 0.11], [bx + 0.02, 0.06, bz + 0.15]);

  // Two benches on the east and west edges, facing in
  for (const side of [-1, 1]) {
    const x = side * 0.8, z = 0.32;
    box(b, wall, [0.1, 0.08, 0.34], [x, 0.04, z]);
    box(b, cream, [0.12, 0.014, 0.36], [x, 0.087, z]);
    box(b, accent, [0.025, 0.12, 0.34], [x + side * 0.055, 0.14, z]);
  }

  // Lantern between the tower and the swing
  pillar(b, style.wall, -0.05, -0.78, 0.02, 0.5, 0.035);
  box(b, roof, [0.09, 0.025, 0.09], [-0.05, 0.6, -0.78]);
  b.add(light, new THREE.SphereGeometry(0.04, 12, 10), { pos: [-0.05, 0.55, -0.78] });
  b.flushInto(root);

  // Swings: a seat on two cream chains, hinged at the top beam
  const swings = [0.36, 0.68].map((x, i) => {
    const swing = new THREE.Group();
    swing.position.set(x, topY + 0.01, sz);
    const parts = new StaticGeometryBatcher();
    for (const dx of [-0.06, 0.06]) {
      parts.add(cream, new THREE.CylinderGeometry(0.006, 0.006, topY - 0.14, 6), { pos: [dx, -(topY - 0.14) / 2, 0] });
    }
    box(parts, i ? accent : wall, [0.15, 0.025, 0.08], [0, -(topY - 0.13), 0]);
    parts.flushInto(swing);
    root.add(swing);
    addSeat(root, {
      object: swing, local: new THREE.Vector3(0, -(topY - 0.13) + 0.015, 0), face: new THREE.Vector3(0, 0, 1), pose: 'ride',
      label: 'Schaukel'
    });
    return swing;
  });

  // Seesaw (south-west): a cream pivot block and a plank with handles
  const wx = -0.48, wz = 0.55;
  const pivot = new StaticGeometryBatcher();
  box(pivot, cream, [0.08, 0.1, 0.1], [wx, 0.07, wz]);
  pivot.flushInto(root);
  const plank = new THREE.Group();
  plank.position.set(wx, 0.13, wz);
  const plankParts = new StaticGeometryBatcher();
  box(plankParts, wall, [0.74, 0.025, 0.09], [0, 0, 0]);
  for (const s of [-1, 1]) {
    box(plankParts, accent, [0.1, 0.03, 0.1], [s * 0.3, 0.025, 0]);
    beam(plankParts, cream, new THREE.Vector3(s * 0.22, 0.01, 0), new THREE.Vector3(s * 0.22, 0.12, 0), 0.008);
    box(plankParts, cream, [0.012, 0.012, 0.09], [s * 0.22, 0.12, 0]);
  }
  plankParts.flushInto(plank);
  root.add(plank);
  for (const s of [-1, 1]) {
    addSeat(root, { object: plank, local: new THREE.Vector3(s * 0.3, 0.04, 0), face: new THREE.Vector3(-s, 0, 0), pose: 'ride', label: 'Wippe' });
  }
  // Bench seats: walk there and sit
  for (const side of [-1, 1]) {
    for (const dz of [-0.08, 0.08]) {
      addSeat(root, {
        object: root, local: new THREE.Vector3(side * 0.8 - side * 0.01, 0.094, 0.32 + dz),
        face: new THREE.Vector3(-side, 0, 0), pose: 'sit'
      });
    }
  }

  root.userData.nightLightOffset = new THREE.Vector3(-0.05, 0.55, -0.78);
  root.userData.nightLightColor = 0xffd9a8;
  root.userData.nightLightPriority = 0.6;

  const phase = (seed % 10) * 0.7;
  root.userData.animateRide = (elapsed: number) => {
    swings.forEach((swing, i) => {
      swing.rotation.x = Math.sin(elapsed * 1.9 + phase + i * 1.4) * 0.32;
    });
    plank.rotation.z = Math.sin(elapsed * 0.9 + phase) * 0.17;
  };
  root.userData.animateRide(0);
  return root;
}

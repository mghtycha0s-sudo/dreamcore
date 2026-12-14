import * as THREE from 'three';
import type { AdjacencyContext } from '../../AdjacencyResolver';
import { addSeat } from '../../seats';
import { StaticGeometryBatcher } from '../buildingBuilders';
import { rideCycle } from '../flatRideBuilders';
import { calmGlow } from './mysticKit';
import { BUILT_STYLES, CREAM, beam, disc, pillar, ribbedTower, roofTone, stripedCone, stucco, valance } from './builtKit';

/*
 * Surreal-Test Kettenkarussell (`park_swing_ride`, 2×2), built like the city:
 * "Markisen-Kettenflieger". A square ribbed tower like the Spire-Turm on a
 * round stucco dais; its crown is a round drum with a striped awning roof and
 * a scalloped valance like the carousel, a band of calm bulbs under it.
 * Little stucco chairs with a back hang on cream chains and fly out as the
 * crown turns and climbs. Lantern pillars at the corners. Replaces the
 * "Schwebeschaukel" (surrealSwingRide.ts, kept as it was). Same ride cycle,
 * seats and boarding.
 */

export function buildBuiltSwingRide(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const style = BUILT_STYLES[seed % BUILT_STYLES.length];
  const wall = stucco(style.wall), deep = stucco(style.deep), cream = stucco(CREAM);
  const roof = stucco(roofTone(style.wall)), accent = stucco(style.accent);
  const light = calmGlow(0xfff0d6);
  const count = 10, attach = 0.52, chain = 0.98, restY = 1.28, lift = 0.27, maxTilt = 0.42;

  // Dais, the ribbed tower and lantern pillars
  const base = new StaticGeometryBatcher();
  disc(base, cream, 0.84, 0.03, 0.015);
  disc(base, wall, 0.8, 0.06, 0.06);
  disc(base, cream, 0.815, 0.016, 0.095);
  disc(base, roof, 0.6, 0.008, 0.106);
  base.add(cream, new THREE.BoxGeometry(0.34, 0.06, 0.34), { pos: [0, 0.13, 0] });
  // Tall enough that the crown slides up along it when it climbs
  const top = ribbedTower(base, style.wall, 0, 0, 0.16, restY + lift + 0.05 - 0.16, 0.12, 0.2);
  base.add(cream, new THREE.BoxGeometry(0.22, 0.03, 0.22), { pos: [0, top + 0.015, 0] });
  for (const x of [-0.84, 0.84]) {
    for (const z of [-0.84, 0.84]) {
      pillar(base, style.wall, x, z, 0, 0.42, 0.06);
      base.add(light, new THREE.SphereGeometry(0.035, 10, 8), { pos: [x, 0.47, z] });
    }
  }
  base.flushInto(root);

  // The crown: a drum, a striped awning roof with a valance and bulbs; it turns and climbs
  const crown = new THREE.Group();
  const parts = new StaticGeometryBatcher();
  const ringR = attach + 0.08;
  disc(parts, wall, 0.2, 0.16, 0.0, 20);
  disc(parts, cream, 0.215, 0.02, 0.08, 20);
  disc(parts, roof, ringR, 0.05, 0.01, 40);
  disc(parts, cream, ringR + 0.015, 0.016, 0.042, 40);
  parts.add(wall, new THREE.CylinderGeometry(ringR + 0.01, ringR + 0.01, 0.07, 48, 1, true), { pos: [0, -0.02, 0] });
  const roofH = 0.3;
  stripedCone(parts, accent, cream, ringR + 0.06, 0.06, roofH, 0.05, 12);
  valance(parts, accent, cream, ringR + 0.055, 0.045, 24, 0.045);
  for (let i = 0; i < 20; i++) {
    const a = (i + 0.5) * Math.PI / 10;
    parts.add(light, new THREE.SphereGeometry(0.018, 8, 6), { pos: [Math.cos(a) * (ringR + 0.02), -0.06, Math.sin(a) * (ringR + 0.02)] });
  }
  const tipY = 0.05 + roofH;
  disc(parts, wall, 0.07, 0.07, tipY + 0.03, 16);
  parts.add(accent, new THREE.ConeGeometry(0.06, 0.12, 16), { pos: [0, tipY + 0.125, 0] });
  parts.add(light, new THREE.SphereGeometry(0.035, 12, 10), { pos: [0, tipY + 0.23, 0] });
  parts.flushInto(crown);
  root.add(crown);

  // Little stucco chairs on cream chains, hinged at the rim: local +x points out, +z ahead
  const seatY = -chain + 0.02;
  const chairColors = [style.wall, style.accent, CREAM];
  const swings = Array.from({ length: count }, (_, i) => {
    const a = i * Math.PI * 2 / count;
    const arm = new THREE.Group();
    arm.position.set(Math.cos(a) * attach, 0, Math.sin(a) * attach);
    arm.rotation.y = -a;
    const swing = new THREE.Group();
    const chair = new StaticGeometryBatcher();
    const paint = stucco(chairColors[(i + seed) % chairColors.length]);
    for (const side of [-1, 1]) {
      beam(chair, cream, new THREE.Vector3(0, 0, side * 0.02), new THREE.Vector3(0, seatY + 0.05, side * 0.06), 0.006);
    }
    chair.add(paint, new THREE.BoxGeometry(0.13, 0.03, 0.14), { pos: [0, seatY, 0] });
    chair.add(cream, new THREE.BoxGeometry(0.14, 0.01, 0.15), { pos: [0, seatY + 0.02, 0] });
    chair.add(paint, new THREE.BoxGeometry(0.13, 0.13, 0.025), { pos: [0, seatY + 0.075, -0.07] });
    chair.add(deep, new THREE.BoxGeometry(0.13, 0.012, 0.012), { pos: [0, seatY + 0.06, 0.07] });
    chair.flushInto(swing);
    arm.add(swing);
    crown.add(arm);
    return swing;
  });

  root.userData.nightLightOffset = new THREE.Vector3(0, restY, 0);
  root.userData.nightLightColor = 0xffd9a8;

  const ride = rideCycle(seed, 3.5, 12, 4);
  root.userData.animateRide = (elapsed: number) => {
    const { speed, travel } = ride.at(elapsed);
    crown.position.y = restY + lift * THREE.MathUtils.smoothstep(speed, 0, 0.8);
    crown.rotation.y = -travel * 1.1 - seed % 12;
    swings.forEach((swing, i) => {
      swing.rotation.z = speed * speed * (maxTilt + Math.sin(travel * 1.7 + i * Math.PI * 0.4) * 0.035);
    });
  };
  root.userData.animateRide(0);

  for (const swing of swings) {
    addSeat(root, {
      object: swing, local: new THREE.Vector3(0, seatY + 0.015, 0), face: new THREE.Vector3(0, 0, 1),
      pose: 'ride', gate: ride.gate, kind: 'rotor'
    });
  }
  return root;
}

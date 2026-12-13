import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { halo, poolBounds, poolroomPassages, poolroomWater, rearHall, sideHall } from '../shaders/poolrooms';
import { orbMaterial, pastelMaterial, sharedLampMaterial, StaticGeometryBatcher } from './buildingBuilders';
import { poolTileMaterial } from './liminalBuilders';
import { moonPalette } from './moonHouse';
import { moonBrass, stationRose } from './stationArchitecture';

type Point = [number, number, number];

/** An open, L-shaped bath. Both galleries frame the pool from the default
 * camera direction, leaving the two near edges clear even when zoomed out. */
export function buildPoolrooms(seed: number): THREE.Group {
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const palette = moonPalette(seed);
  const stucco = pastelMaterial(palette.wall);
  const cap = pastelMaterial(palette.roof);
  const stone = pastelMaterial(0xffead5);
  const turquoise = pastelMaterial(0x39949e);
  const gold = moonBrass();
  const tiles = poolTileMaterial();
  const { x, z, width, depth, y } = poolBounds;
  const box = (mat: THREE.Material, size: Point, pos: Point, radius = 0) => {
    const shape = radius ? new RoundedBoxGeometry(...size, 2, radius) : new THREE.BoxGeometry(...size);
    batch.add(mat, shape, { pos, uvScale: 1.65 });
  };

  // The water is a single plane so the existing water-light and indirect
  // lighting fields can use its bounds on any terrace, including when rotated.
  box(tiles, [3.95, 0.15, 2.95], [0, 0.052, 0], 0.065);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2).translate(x, 0, z),
    poolroomWater()
  );
  water.position.y = y;
  water.userData.waterSurface = true;
  water.userData.noAO = true;
  group.add(water);
  for (const sign of [-1, 1]) {
    box(turquoise, [width, 0.036, 0.036], [x, y + 0.006, z + sign * depth / 2]);
    box(turquoise, [0.036, 0.036, depth], [x + sign * width / 2, y + 0.006, z]);
  }
  box(stone, [3.88, 0.075, 0.205], [0, y + 0.026, 1.36], 0.028);
  box(stone, [0.17, 0.075, 2.67], [-1.868, y + 0.026, -0.084], 0.024);
  box(tiles, [3.88, 0.064, 0.26], [0, y + 0.021, -1.307]);
  box(tiles, [0.33, 0.064, 2.46], [1.764, y + 0.021, 0.015]);

  // Build real vaults and columns first. Each recessed plane continues the
  // passage past the back wall. All five planes share one mesh and shader.
  const doors: THREE.PlaneGeometry[] = [];
  function gallery(hall: typeof rearHall, side: boolean): void {
    const { pitch, count, spring, wall, offset } = hall;
    const yaw = side ? -Math.PI / 2 : 0;
    const rot: Point = [0, yaw, 0];
    const at = (u: number, h: number, d = 0): Point =>
      side ? [wall - d, y + h, offset + u] : [offset + u, y + h, wall + d];
    const r = pitch * 0.5 - 0.10;
    const top = spring + r + 0.14;
    const length = count * pitch;
    const beam = (mat: THREE.Material, h: number, rise: number, thickness: number, d = 0) =>
      batch.add(mat, new RoundedBoxGeometry(length + 0.24, rise, thickness, 2, 0.022), { pos: at(0, h, d), rot });
    beam(gold, top - 0.015, 0.032, 0.42);
    beam(cap, top + 0.044, 0.091, 0.49);
    beam(stone, top + 0.10, 0.036, 0.385);
    for (let i = 0; i <= count; i++) {
      const u = i * pitch - length * 0.5;
      batch.add(tiles, new THREE.CylinderGeometry(0.094, 0.112, spring, 16), {
        pos: at(u, spring / 2), uvScale: 1.65
      });
      for (const h of [0.053, spring - 0.045]) {
        batch.add(stone, new THREE.CylinderGeometry(0.139, 0.139, 0.106, 20), { pos: at(u, h) });
        batch.add(gold, new THREE.CylinderGeometry(0.116, 0.116, 0.022, 20), {
          pos: at(u, h < 0.1 ? h + 0.061 : h - 0.061)
        });
      }
    }

    const arch = new THREE.Shape();
    arch.moveTo(-pitch / 2, top);
    arch.lineTo(-pitch / 2, spring);
    arch.lineTo(-r, spring);
    arch.absarc(0, spring, r, Math.PI, 0, true);
    arch.lineTo(pitch / 2, spring);
    arch.lineTo(pitch / 2, top);
    arch.closePath();
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) * pitch - length / 2;
      batch.add(stucco, new THREE.ExtrudeGeometry(arch, { depth: 0.34, bevelEnabled: false, curveSegments: 14 }),
        { pos: at(u, 0, -0.17), rot });
      batch.add(gold, new THREE.TorusGeometry(r + 0.025, 0.012, 5, 28, Math.PI),
        { pos: at(u, spring, 0.172), rot });
      batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.036, 10, 8),
        { pos: at(u, top - 0.065, 0.178) });
      // Low opal skylights repeat the arch rhythm in the overhead view.
      batch.add(gold, new THREE.CylinderGeometry(0.5, 0.53, 0.026, 24), {
        pos: at(u, top + 0.129), rot, scale: [pitch * 0.67, 1, 0.253]
      });
      batch.add(stationRose(), new THREE.SphereGeometry(0.5, 24, 7, 0, Math.PI * 2, 0, Math.PI / 2), {
        pos: at(u, top + 0.142), rot, scale: [pitch * 0.64, 0.16, 0.226]
      });
      const door = new THREE.PlaneGeometry(pitch, top);
      const uv = door.attributes.uv;
      for (let j = 0; j < uv.count; j++) {
        uv.setXY(j, (uv.getX(j) - 0.5) * pitch / r, uv.getY(j) * top * 1.4 / spring);
      }
      door.rotateY(yaw).translate(...at(u, top / 2, -0.092));
      doors.push(door);
    }
  }
  gallery(rearHall, false);
  gallery(sideHall, true);
  const passages = new THREE.Mesh(mergeGeometries(doors), poolroomPassages());
  doors.forEach(door => door.dispose());
  group.add(passages);

  // Submerged ladder at the open edge, with two curved brass handrails.
  for (const u of [-1.33, -1.03]) {
    batch.add(gold, new THREE.TorusGeometry(0.119, 0.017, 8, 18, Math.PI),
      { pos: [u, y + 0.176, 1.193], rot: [0, Math.PI / 2, 0] });
    for (const v of [1.074, 1.312]) {
      batch.add(gold, new THREE.CylinderGeometry(0.017, 0.017, 0.18, 8), { pos: [u, y + 0.087, v] });
    }
  }
  box(stone, [0.32, 0.035, 0.067], [-1.18, y + 0.052, 1.074]);

  // A single unsupported light hangs over the pool. Its mirror image is
  // computed in the water shader, including the changing camera direction.
  const center: Point = [halo.x, y + halo.y, halo.z];
  const turn: Point = [0, halo.yaw, 0];
  batch.add(gold, new THREE.TorusGeometry(halo.radius + 0.029, 0.012, 6, 48), { pos: center, rot: turn });
  batch.add(sharedLampMaterial, new THREE.TorusGeometry(halo.radius, 0.021, 8, 48), { pos: center, rot: turn });
  batch.add(orbMaterial(0xffbb95), new THREE.SphereGeometry(0.098, 20, 12), { pos: center });
  batch.flushInto(group);
  group.userData.bounceColor = stucco.color;
  return group;
}

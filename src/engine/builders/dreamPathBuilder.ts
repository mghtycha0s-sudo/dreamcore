import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import {
  PASTEL,
  PAVING_HEIGHT,
  StaticGeometryBatcher,
  orbMaterial,
  pastelMaterial,
  pavingMaterial,
  sharedLampMaterial
} from './buildingBuilders';
import { buildCypressGeometry, groveMaterials } from './natureBuilder';
import { TERRACE_STEP } from '../../state/worldState';

const axes = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const curbWidth = 0.05;

/** Also lays the footpath under a rail crossing (railBuilders). */
export function addPaving(batch: StaticGeometryBatcher, openEdges: number, seed: number): void {
  batch.add(pavingMaterial(), new THREE.BoxGeometry(1, PAVING_HEIGHT, 1), {
    pos: [0, PAVING_HEIGHT / 2, 0], uvScale: 1
  });
  const curb = pavingMaterial((seed & 1) + 2);
  axes.forEach(([dx, dz], side) => {
    if (openEdges & (1 << side)) return;
    // The north/south curb owns the outer corners; adjoining faces never overlap.
    const trimNorth = dx && !(openEdges & 1) ? curbWidth : 0;
    const trimSouth = dx && !(openEdges & 4) ? curbWidth : 0;
    const width = dx ? curbWidth : 1;
    const depth = dx ? 1 - trimNorth - trimSouth : curbWidth;
    const inset = (1 - curbWidth) / 2;
    batch.add(curb, new THREE.BoxGeometry(width, 0.028, depth), {
      pos: [dx * inset, PAVING_HEIGHT + 0.014, dz * inset + (trimNorth - trimSouth) / 2],
      uvScale: 1
    });
  });
}

// Glowing bollards on every outer corner where two curbs meet.
function addCornerBollards(batch: StaticGeometryBatcher, openEdges: number): boolean {
  const closed = (side: number) => !(openEdges & (1 << side));
  const corners: [number, number, number, number][] = [[0, 3, -1, -1], [0, 1, 1, -1], [2, 1, 1, 1], [2, 3, -1, 1]];
  let placed = false;
  for (const [a, b, sx, sz] of corners) {
    if (!closed(a) || !closed(b)) continue;
    const x = sx * 0.42, z = sz * 0.42;
    batch.addRepeated(pastelMaterial(PASTEL.cream), new THREE.CylinderGeometry(0.03, 0.035, 0.14, 8), { pos: [x, 0.1, z] });
    batch.addRepeated(sharedLampMaterial, new THREE.CylinderGeometry(0.032, 0.032, 0.035, 8), { pos: [x, 0.19, z] });
    placed = true;
  }
  return placed;
}

function addPlazaHighlight(batch: StaticGeometryBatcher, group: THREE.Group, variant: number): void {
  const trim = pastelMaterial(PASTEL.cream);
  // Built in grid coordinates on the NW owner, at the common corner of all four tiles.
  const x = 0.5, z = 0.5;
  if (variant === 0) {
    // Round reflecting basin with a hovering orb
    batch.add(trim, new THREE.CylinderGeometry(0.38, 0.4, 0.1, 28), { pos: [x, 0.08, z] });
    batch.add(pastelMaterial(0x8fcfe0), new THREE.CylinderGeometry(0.33, 0.33, 0.02, 28), { pos: [x, 0.13, z] });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), orbMaterial(0xffa25a));
    orb.position.set(x, 0.62, z);
    orb.userData.isFloatingOrb = true;
    orb.userData.baseY = 0.62;
    orb.userData.orbPhase = 1.3;
    group.add(orb);
  } else if (variant === 1) {
    // Cypress in a pastel planter
    batch.add(pastelMaterial(PASTEL.peach), new THREE.BoxGeometry(0.42, 0.2, 0.42), { pos: [x, 0.13, z] });
    const g = groveMaterials();
    batch.add(g.foliage[0], buildCypressGeometry(1.3, 0.2), { pos: [x, 0.23, z] });
  } else if (variant === 2) {
    // Miniature ribbed pink needle
    batch.add(trim, new THREE.BoxGeometry(0.44, 0.08, 0.44), { pos: [x, 0.07, z] });
    for (let i = 0; i < 6; i++) {
      batch.add(pastelMaterial(PASTEL.pink), new THREE.BoxGeometry(0.2 - i * 0.02, 0.1, 0.2 - i * 0.02), { pos: [x, 0.16 + i * 0.12, z] });
      batch.add(pastelMaterial(PASTEL.cream), new THREE.BoxGeometry(0.22 - i * 0.02, 0.02, 0.22 - i * 0.02), { pos: [x, 0.22 + i * 0.12, z] });
    }
    batch.add(pastelMaterial(PASTEL.pink), new THREE.ConeGeometry(0.08, 0.4, 4), { pos: [x, 1.07, z], rot: [0, Math.PI / 4, 0] });
  } else {
    // Two tall lanterns on opposite corners keep the square open.
    for (const t of [-0.74, 0.74]) {
      const px = x + t, pz = z - t;
      batch.addRepeated(trim, new THREE.CylinderGeometry(0.025, 0.035, 0.7, 8), { pos: [px, 0.38, pz] });
      batch.addRepeated(sharedLampMaterial, new THREE.SphereGeometry(0.07, 14, 10), { pos: [px, 0.78, pz] });
    }
  }
  group.userData.nightLightOffset = new THREE.Vector3(x, 0.6, z);
  group.userData.nightLightColor = 0xffb27a;
  group.userData.nightLightPriority = 2;
}

/** Stair flight rising to a path one terrace level higher on the given grid side. */
function addStairs(batch: StaticGeometryBatcher, side: number, rise: number): void {
  const [dx, dz] = axes[side];
  const steps = 4;
  const run = 0.5 / steps;
  const stepMat = pavingMaterial(1);
  const cheek = pastelMaterial(PASTEL.cream);
  for (let i = 0; i < steps; i++) {
    const h = PAVING_HEIGHT + (rise * (i + 1)) / steps;
    const d = (i + 0.5) * run;
    const w = 0.72, depth = run + 0.002;
    batch.add(stepMat, new THREE.BoxGeometry(dx ? depth : w, h, dx ? w : depth), {
      pos: [dx * d, h / 2, dz * d], uvScale: 1
    });
  }
  // Low cheek walls on both sides of the flight
  for (const s of [-1, 1]) {
    const ox = dz ? s * 0.39 : 0, oz = dx ? s * 0.39 : 0;
    batch.add(cheek, new THREE.BoxGeometry(dx ? 0.5 : 0.06, rise + 0.08, dx ? 0.06 : 0.5), {
      pos: [dx * 0.25 + ox, (rise + 0.08) / 2, dz * 0.25 + oz]
    });
  }
}

/** Smooth lilac-grey paving that connects to neighbours and entrances. */
export function buildDreamPathMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const plaza = adjacency?.cluster2x2;
  const openEdges = (adjacency?.pathConnectMask ?? 0) | (adjacency?.sameTypeMask ?? 0);
  addPaving(batch, openEdges, plaza?.isPartOf2x2 ? 0 : seed);
  if (adjacency?.parkForecourt && !adjacency.stairUpMask) {
    // A flush terrazzo sun in the existing pavement keeps all four approaches clear.
    for (const [radius, color, height] of [[0.38, 0xbc8793, 0.003], [0.30, 0xe9cbaa, 0.006], [0.23, 0xac91ae, 0.009]]) {
      batch.add(pastelMaterial(color), new THREE.CylinderGeometry(radius, radius, 0.005, 24), { pos: [0, PAVING_HEIGHT + height, 0] });
    }
    batch.add(sharedLampMaterial, new THREE.CylinderGeometry(0.13, 0.13, 0.008, 4), { pos: [0, PAVING_HEIGHT + 0.014, 0] });
  }
  if (!plaza?.isPartOf2x2 && addCornerBollards(batch, openEdges) && !group.userData.nightLightOffset) {
    group.userData.nightLightOffset = new THREE.Vector3(0, 0.25, 0);
    group.userData.nightLightColor = 0xffc08a;
    group.userData.nightLightPriority = 0.5;
  }
  if (plaza?.isAnchor) addPlazaHighlight(batch, group, plaza.variant);
  for (let side = 0; side < 4; side++) {
    if ((adjacency?.stairUpMask ?? 0) & (1 << side)) addStairs(batch, side, TERRACE_STEP);
  }
  batch.flushInto(group);

  // Cancel the placed rotation: UVs, exits and the shared centre follow the grid.
  const angle = (adjacency?.rotation ?? 0) * Math.PI / 2;
  const up = new THREE.Vector3(0, 1, 0);
  for (const mesh of group.children) {
    mesh.position.applyAxisAngle(up, angle);
    mesh.rotateOnWorldAxis(up, angle);
  }
  for (const mesh of group.children) {
    if (mesh.userData.isFloatingOrb) mesh.userData.baseY = mesh.position.y;
  }
  group.userData.nightLightOffset?.applyAxisAngle(up, angle);
  return group;
}

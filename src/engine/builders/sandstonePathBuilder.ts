import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { getPixelTexture } from '../textures/pixelTextureFactory';
import { getSharedBuildingMaterials, pavingMaterial, PAVING_HEIGHT, StaticGeometryBatcher } from './buildingBuilders';

const axes = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const curbWidth = 0.048;
let foliage: THREE.MeshStandardMaterial | undefined;
let basinWater: THREE.MeshStandardMaterial | undefined;

function addPaving(batch: StaticGeometryBatcher, openEdges: number, seed: number): void {
  batch.add(pavingMaterial(), new THREE.BoxGeometry(1, PAVING_HEIGHT, 1), {
    pos: [0, PAVING_HEIGHT / 2, 0], uvScale: 1
  });
  const curb = pavingMaterial(seed & 3);
  axes.forEach(([dx, dz], side) => {
    if (openEdges & (1 << side)) return;
    // The north/south curb owns the outer corners; adjoining faces never overlap.
    const trimNorth = dx && !(openEdges & 1) ? curbWidth : 0;
    const trimSouth = dx && !(openEdges & 4) ? curbWidth : 0;
    const width = dx ? curbWidth : 1;
    const depth = dx ? 1 - trimNorth - trimSouth : curbWidth;
    const inset = (1 - curbWidth) / 2;
    batch.add(curb, new THREE.BoxGeometry(width, 0.031, depth), {
      pos: [dx * inset, PAVING_HEIGHT + 0.0155, dz * inset + (trimNorth - trimSouth) / 2],
      uvScale: 1
    });
  });
}

function addPlazaHighlight(batch: StaticGeometryBatcher, group: THREE.Group, variant: number): void {
  const m = getSharedBuildingMaterials();
  // Built in grid coordinates on the NW owner, at the common corner of all four tiles.
  const x = 0.5, z = 0.5;
  if (variant === 0) {
    batch.add(m.matSandstoneDark, new THREE.CylinderGeometry(0.34, 0.38, 0.09, 8), { pos: [x, 0.08, z] });
    batch.add(m.matTuraLimestone, new THREE.CylinderGeometry(0.32, 0.28, 0.16, 8), { pos: [x, 0.19, z] });
    basinWater ??= new THREE.MeshStandardMaterial({
      map: getPixelTexture('turaLimestone'), color: 0x55a7aa, roughness: 0.25
    });
    batch.add(basinWater, new THREE.CylinderGeometry(0.269, 0.269, 0.012, 8), { pos: [x, 0.273, z] });
    batch.add(m.matSandstoneDark, new THREE.CylinderGeometry(0.045, 0.075, 0.23, 8), { pos: [x, 0.39, z] });
    batch.add(m.matTuraLimestone, new THREE.CylinderGeometry(0.13, 0.06, 0.065, 8), { pos: [x, 0.515, z] });
  } else if (variant === 1) {
    batch.add(m.matSandstone, new THREE.CylinderGeometry(0.32, 0.33, 0.14, 8), { pos: [x, 0.105, z] });
    batch.add(m.matMudbrickWarm, new THREE.CylinderGeometry(0.265, 0.265, 0.02, 8), { pos: [x, 0.178, z] });
    batch.add(m.matWoodPlanks, new THREE.CylinderGeometry(0.047, 0.084, 0.87, 7), {
      pos: [x - 0.026, 0.61, z], rot: [0, 0, 0.06]
    });
    foliage ??= new THREE.MeshStandardMaterial({
      map: getPixelTexture('woodPlanks'), color: 0x6f994f, roughness: 0.93, side: THREE.DoubleSide
    });
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.BufferGeometry();
      const reach = 0.47 + (i % 2) * 0.10;
      leaf.setAttribute('position', new THREE.Float32BufferAttribute([
        0, 0, 0, 0.20, 0.13, -0.085, 0.26, 0.17, 0,
        0, 0, 0, 0.26, 0.17, 0, 0.20, 0.13, 0.085,
        0.20, 0.13, -0.085, reach, -0.13, 0, 0.26, 0.17, 0,
        0.26, 0.17, 0, reach, -0.13, 0, 0.20, 0.13, 0.085
      ], 3));
      batch.add(foliage, leaf, { pos: [x - 0.052, 1.04, z], rot: [0, i * Math.PI * 2 / 9, 0] });
    }
  } else if (variant === 2) {
    batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.44, 0.09, 0.44), { pos: [x, 0.08, z] });
    batch.add(m.matTuraLimestone, new THREE.BoxGeometry(0.33, 0.10, 0.33), { pos: [x, 0.17, z] });
    batch.add(m.matSandstone, new THREE.CylinderGeometry(0.10, 0.165, 0.65, 4), {
      pos: [x, 0.54, z], rot: [0, Math.PI / 4, 0]
    });
    batch.add(m.matTuraLimestone, new THREE.ConeGeometry(0.10, 0.16, 4), {
      pos: [x, 0.945, z], rot: [0, Math.PI / 4, 0]
    });
  } else {
    // Keep the square clear between two lanterns on opposite corners.
    for (const t of [-0.74, 0.74]) {
      const px = x + t, pz = z - t;
      batch.addRepeated(m.matSandstone, new THREE.BoxGeometry(0.17, 0.10, 0.17), { pos: [px, 0.085, pz] });
      batch.addRepeated(m.matWoodDark, new THREE.BoxGeometry(0.048, 0.42, 0.048), { pos: [px, 0.34, pz] });
      batch.addRepeated(m.matBrazierFire, new THREE.CylinderGeometry(0.062, 0.05, 0.105, 6), { pos: [px, 0.59, pz] });
      batch.addRepeated(m.matWoodDark, new THREE.ConeGeometry(0.094, 0.073, 6), { pos: [px, 0.68, pz] });
    }
    group.userData.nightLightOffset = new THREE.Vector3(x, 0.64, z);
    group.userData.nightLightColor = 0xffb35d;
    group.userData.nightLightPriority = 2;
  }
}

export function buildSandstonePathMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const plaza = adjacency?.cluster2x2;
  const openEdges = (adjacency?.pathConnectMask ?? 0) | (adjacency?.sameTypeMask ?? 0);
  addPaving(batch, openEdges, plaza?.isPartOf2x2 ? 0 : seed);
  if (plaza?.isAnchor) addPlazaHighlight(batch, group, plaza.variant);
  batch.flushInto(group);

  // Cancel the placed rotation: UVs, exits and the shared centre follow the grid.
  const angle = (adjacency?.rotation ?? 0) * Math.PI / 2;
  const up = new THREE.Vector3(0, 1, 0);
  for (const mesh of group.children) {
    mesh.position.applyAxisAngle(up, angle);
    mesh.rotateOnWorldAxis(up, angle);
  }
  group.userData.nightLightOffset?.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
  return group;
}

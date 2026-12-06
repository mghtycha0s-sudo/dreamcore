import * as THREE from 'three';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { getPixelTexture } from '../textures/pixelTextureFactory';
import { getSharedBuildingMaterials, StaticGeometryBatcher } from './buildingBuilders';

const axes = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const halfWidth = 0.30;
const curbWidth = 0.048;
const floorHeight = 0.035;
const pavingMaterials: THREE.MeshStandardMaterial[] = [];
const pavingTints = [0xfff6e5, 0xf1dfc7, 0xffe6c6, 0xf4eee2];
let foliage: THREE.MeshStandardMaterial | undefined;
let basinWater: THREE.MeshStandardMaterial | undefined;

function pavingMaterial(variant: number) {
  return pavingMaterials[variant] ??= new THREE.MeshStandardMaterial({
    map: getPixelTexture('sandstonePaving'), color: pavingTints[variant], roughness: 0.94
  });
}

// Walk the perimeter from north through east. Two connected arms share a
// rounded inside corner. Two closed arms form a quarter of a dead-end cap.
function outline(mask: number, plaza: boolean): THREE.Vector2[] {
  const points: THREE.Vector2[] = [];
  axes.forEach(([dx, dz], i) => {
    const point = (forward: number, right: number) => {
      const p = new THREE.Vector2(dx * forward - dz * right, dz * forward + dx * right);
      if (!points.length || p.distanceToSquared(points[points.length - 1]) > 1e-10) points.push(p);
    };
    if (plaza) {
      for (const t of [-0.5, -halfWidth, halfWidth]) point(0.5, t);
      return;
    }
    const a = mask & (1 << i);
    const b = mask & (1 << ((i + 1) % 4));
    if (a) point(0.5, halfWidth);
    if (a && b) {
      const fillet = 0.085;
      for (let j = 0; j <= 3; j++) {
        const angle = j * Math.PI / 6;
        point(halfWidth + fillet * (1 - Math.sin(angle)), halfWidth + fillet * (1 - Math.cos(angle)));
      }
    } else if (a) {
      point(0, halfWidth);
    } else if (b) {
      point(halfWidth, 0);
    } else {
      for (let j = 0; j <= 5; j++) {
        const angle = j * Math.PI / 10;
        point(halfWidth * Math.cos(angle), halfWidth * Math.sin(angle));
      }
    }
    if (b) point(halfWidth, 0.5);
  });
  if (points[0].distanceToSquared(points[points.length - 1]) < 1e-10) points.pop();
  return points;
}

function slab(points: THREE.Vector2[], thickness: number) {
  const shape = new THREE.Shape(points.map(p => new THREE.Vector2(p.x, -p.y)));
  return new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false }).rotateX(-Math.PI / 2);
}

function addPaving(batch: StaticGeometryBatcher, material: THREE.Material,
  mask: number, plaza: boolean, plazaNeighbors: number): void {
  const points = outline(mask, plaza);
  batch.add(material, slab(points, floorHeight), { uvScale: 1 });
  const count = points.length;
  const normals = points.map((p, i) => {
    const q = points[(i + 1) % count];
    const open = axes.some(([dx, dz], side) => {
      if (!(mask & (1 << side))) return false;
      if (p.x * dx + p.y * dz !== 0.5 || q.x * dx + q.y * dz !== 0.5) return false;
      const across = ((p.y + q.y) * dx - (p.x + q.x) * dz) / 2;
      return (plazaNeighbors & (1 << side)) !== 0 || Math.abs(across) <= halfWidth;
    });
    return open ? new THREE.Vector2() : new THREE.Vector2(p.y - q.y, q.x - p.x).normalize();
  });
  const inner = points.map((p, i) => {
    const prev = normals[(i + count - 1) % count], next = normals[i];
    return p.clone().addScaledVector(prev.clone().add(next), curbWidth / (1 + prev.dot(next)));
  });
  for (let i = 0; i < count; i++) {
    if (!normals[i].lengthSq()) continue;
    const j = (i + 1) % count;
    batch.add(material, slab([points[i], points[j], inner[j], inner[i]], 0.031), {
      pos: [0, floorHeight, 0], uvScale: 1
    });
  }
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
      batch.add(m.matSandstone, new THREE.BoxGeometry(0.17, 0.10, 0.17), { pos: [px, 0.085, pz] });
      batch.add(m.matWoodDark, new THREE.BoxGeometry(0.048, 0.42, 0.048), { pos: [px, 0.34, pz] });
      batch.add(m.matBrazierFire, new THREE.CylinderGeometry(0.062, 0.05, 0.105, 6), { pos: [px, 0.59, pz] });
      batch.add(m.matWoodDark, new THREE.ConeGeometry(0.094, 0.073, 6), { pos: [px, 0.68, pz] });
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
  const material = pavingMaterial(plaza?.isPartOf2x2 ? 0 : seed & 3);
  addPaving(batch, material, adjacency?.pathConnectMask ?? 0, plaza?.isPartOf2x2 ?? false,
    adjacency?.plazaNeighborMask ?? 0);
  if (plaza?.isAnchor) addPlazaHighlight(batch, group, plaza.variant);
  batch.flushInto(group);

  // Cancel the placed rotation: UVs, exits and the shared centre follow the grid.
  const angle = (adjacency?.rotation ?? 0) * Math.PI / 2;
  for (const mesh of group.children) mesh.rotation.y = angle;
  group.userData.nightLightOffset?.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
  return group;
}

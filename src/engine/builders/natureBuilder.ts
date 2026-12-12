import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LEAF_TINTS, meadowPlant } from './meadowPlants';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { createRng } from '../../utils/prng';
import { StaticGeometryBatcher } from './buildingBuilders';
import { withCloudShadow } from '../shaders/cloudShadow';

let materials: { foliage: THREE.MeshStandardMaterial[]; trunk: THREE.MeshStandardMaterial } | undefined;

const GROVE_GREENS = [0x234f39, 0x1b4231, 0x2e5c3e, 0x31503a];
/** Lighter, bluer greens for the look "Helle Zypressen". */
const GROVE_LIGHT = [0x467b65, 0x3b6d5b, 0x51866b, 0x537b65];
/**
 * Cypresses and pines: dark (false) or light blue-green (true). One switch for
 * the whole game, also used by InstancedPropManager; see docs/optik-aenderungen.md 6b.
 */
export const LIGHT_CONIFERS = false;

/** Dark, faceted conifer greens – the strongest contrast to the pastel city. */
export function groveMaterials() {
  return materials ??= {
    foliage: (LIGHT_CONIFERS ? GROVE_LIGHT : GROVE_GREENS).map(color => withCloudShadow(new THREE.MeshStandardMaterial({
      color, roughness: 0.92, flatShading: true
    }))),
    trunk: withCloudShadow(new THREE.MeshStandardMaterial({ color: 0x4b3b38, roughness: 0.95, flatShading: true }))
  };
}

/** Slim flame-shaped cypress silhouette, base at y = 0. */
export function buildCypressGeometry(height: number, radius: number, segments = 8): THREE.BufferGeometry {
  const profile = [
    [0.0, 0.0], [0.55, 0.04], [0.92, 0.18], [1.0, 0.34], [0.88, 0.56], [0.62, 0.76], [0.3, 0.92], [0.0, 1.0]
  ].map(([r, y]) => new THREE.Vector2(r * radius, y * height));
  return new THREE.LatheGeometry(profile, segments);
}

/** Classic layered pine made of stacked cones, base at y = 0. */
export function buildPineGeometry(height: number, radius: number, layers = 3): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const r = radius * (1 - t * 0.55);
    const h = height * (0.5 - t * 0.08);
    const cone = new THREE.ConeGeometry(r, h, 7).toNonIndexed();
    cone.translate(0, height * (0.12 + t * 0.62) + h / 2, 0);
    parts.push(cone);
  }
  const positions: number[] = [];
  for (const p of parts) positions.push(...(p.attributes.position.array as Float32Array));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Zypressen- & Nebelhain: three to five cypresses and pines with a few low
 * shrubs. Seeds vary the mix, heights and layout.
 */
export function buildDreamGroveMesh(seed: number, _level = 1, adjacency?: AdjacencyContext, soft = false): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const parts: THREE.BufferGeometry[] = [];

  const slots: [number, number][] = [[-0.24, -0.22], [0.22, -0.26], [-0.2, 0.22], [0.25, 0.2], [0.0, 0.0]];
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  // Groves surrounded by groves grow denser and taller, like a real forest edge.
  const dense = adjacency ? Math.min(4, [1, 2, 4, 8].filter(s => adjacency.sameTypeMask & s).length) : 0;
  const count = 3 + Math.floor(rng() * 2) + (dense >= 3 ? 1 : 0);
  for (let i = 0; i < count && i < slots.length; i++) {
    const [sx, sz] = slots[i];
    const x = sx + (rng() - 0.5) * 0.1, z = sz + (rng() - 0.5) * 0.1;
    const h = (0.7 + rng() * 0.75) * (1 + dense * 0.07);
    const tint = Math.floor(rng() * 4);
    const cypress = rng() < 0.6;
    const width = rng(), yaw = rng() * 3;
    if (soft) {
      // Reuse the same seeded slots and species as the original grove.
      const radiusScale = (cypress ? 0.65 : 0.48) + width * 0.14;
      const tree = meadowPlant(cypress ? 'cypress' : 'pine');
      tintPlant(tree, tint);
      parts.push(tree.scale(radiusScale, 0.26 + h * 0.54, radiusScale).rotateY(yaw).translate(x, 0, z));
      continue;
    }
    const m = groveMaterials();
    const foliage = m.foliage[tint];
    batch.add(m.trunk, new THREE.CylinderGeometry(0.02, 0.03, 0.12, 5), { pos: [x, 0.06, z] });
    if (cypress) {
      batch.add(foliage, buildCypressGeometry(h, 0.1 + width * 0.05), { pos: [x, 0.08, z], rot: [0, yaw, 0] });
    } else {
      batch.add(foliage, buildPineGeometry(h * 0.85, 0.17 + width * 0.05), { pos: [x, 0.04, z], rot: [0, yaw, 0] });
    }
  }
  // Low round shrubs fill the gaps
  for (let i = 0; i < 2; i++) {
    const r = 0.06 + rng() * 0.05;
    const x = (rng() - 0.5) * 0.7, z = (rng() - 0.5) * 0.7;
    if (soft) parts.push(meadowPlant('shrub').scale(r * 6, r * 6, r * 6).translate(x, 0, z));
    else batch.add(groveMaterials().foliage[i + 1], new THREE.IcosahedronGeometry(r, 0), {
      pos: [x, r * 0.6, z], scale: [1.2, 0.8, 1.2]
    });
  }
  if (soft) addFoliage(group, mergeGeometries(parts));
  else batch.flushInto(group);
  return group;
}

let meadowMaterial: THREE.MeshStandardMaterial | undefined;

// Keep the vertex gradients on the pickable mesh, shared with the building batches.
function addFoliage(group: THREE.Group, geometry: THREE.BufferGeometry): void {
  meadowMaterial ??= withCloudShadow(new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 0.92
  }));
  const mesh = new THREE.Mesh(geometry, meadowMaterial);
  mesh.userData.batchStatic = true;
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
}

export function addGardenCypress(group: THREE.Group, batch: StaticGeometryBatcher, soft: boolean,
  height: number, radius: number, pos: [number, number, number], tint: number, segments = 8): void {
  if (!soft) {
    batch.add(groveMaterials().foliage[tint], buildCypressGeometry(height, radius, segments), { pos });
    return;
  }
  const tree = meadowPlant('cypress');
  tintPlant(tree, tint);
  addFoliage(group, tree.scale(radius * 5, height * 0.87, radius * 5).translate(...pos));
}

function tintPlant(g: THREE.BufferGeometry, tint: number): void {
  const c = new THREE.Color(LEAF_TINTS[tint]);
  const col = g.getAttribute('color');
  for (let i = 0; i < col.count; i++) {
    col.setXYZ(i, col.getX(i) * c.r, col.getY(i) * c.g, col.getZ(i) * c.b);
  }
}

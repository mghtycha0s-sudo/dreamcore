import * as THREE from 'three';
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
 * Zypressen- & Nebelhain: three to five dark cypresses and pines with a few low
 * shrubs. Seeds vary the mix, heights and layout.
 */
export function buildDreamGroveMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const m = groveMaterials();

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
    const foliage = m.foliage[Math.floor(rng() * m.foliage.length)];
    batch.add(m.trunk, new THREE.CylinderGeometry(0.02, 0.03, 0.12, 5), { pos: [x, 0.06, z] });
    if (rng() < 0.6) {
      batch.add(foliage, buildCypressGeometry(h, 0.1 + rng() * 0.05), { pos: [x, 0.08, z], rot: [0, rng() * 3, 0] });
    } else {
      batch.add(foliage, buildPineGeometry(h * 0.85, 0.17 + rng() * 0.05), { pos: [x, 0.04, z], rot: [0, rng() * 3, 0] });
    }
  }
  // Low round shrubs fill the gaps
  for (let i = 0; i < 2; i++) {
    const r = 0.06 + rng() * 0.05;
    batch.add(m.foliage[(i + 1) % m.foliage.length], new THREE.IcosahedronGeometry(r, 0), {
      pos: [(rng() - 0.5) * 0.7, r * 0.6, (rng() - 0.5) * 0.7], scale: [1.2, 0.8, 1.2]
    });
  }
  batch.flushInto(group);
  return group;
}

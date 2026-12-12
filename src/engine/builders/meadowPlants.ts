import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Colours are baked into the prototypes. Per-instance tints give neighbouring trees
// different hues without a separate material for every crown, branch or shoot.
export const LEAF_TINTS = [0xfff6dc, 0xd8f5ff, 0xf1ffec, 0xe7e6fb];

function shaded(geo: THREE.BufferGeometry, base: number, tip: number): THREE.BufferGeometry {
  const p = geo.getAttribute('position');
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const low = new THREE.Color(base), high = new THREE.Color(tip), c = new THREE.Color();
  const colors = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    c.lerpColors(low, high, (p.getY(i) - min.y) / (max.y - min.y));
    colors.setXYZ(i, c.r, c.g, c.b);
  }
  geo.setAttribute('color', colors);
  geo.deleteAttribute('uv');
  return geo;
}

/** Overlapping, slightly tilted leaf masses with cooler undersides. */
function leaves(x: number, y: number, z: number, rx: number, ry: number, rz: number, tilt: number, tip: number) {
  const g = new THREE.IcosahedronGeometry(1, 0).rotateY(tilt * 5).scale(rx, ry, rz).rotateZ(tilt);
  return shaded(g.translate(x, y, z), 0x366866, tip);
}

function stem(h: number, radius: number, x: number, y: number, tilt: number) {
  const g = new THREE.CylinderGeometry(radius * 0.62, radius, h, 5, 1, true).toNonIndexed();
  return shaded(g.translate(0, h / 2, 0).rotateZ(tilt).translate(x, y, 0), 0x765264, 0xc4997e);
}

type Plant = 'pine' | 'cypress' | 'shrub';
// CPU-only masters. Each batch or instanced mesh owns and disposes its own geometry.
const prototypes = new Map<Plant, THREE.BufferGeometry>();

export function meadowPlant(kind: Plant): THREE.BufferGeometry {
  let g = prototypes.get(kind);
  if (!g) {
    g = kind === 'shrub' ? meadowShrub() : meadowTree(kind);
    prototypes.set(kind, g);
  }
  return g.clone();
}

function meadowTree(kind: 'pine' | 'cypress'): THREE.BufferGeometry {
  // Umbrella pines have a visible fork. Cypresses keep a narrow, rounded silhouette.
  return mergeGeometries(kind === 'pine' ? [
    stem(0.65, 0.047, 0, 0, -0.07),
    stem(0.34, 0.027, 0.02, 0.31, 0.72),
    leaves(-0.18, 0.62, -0.025, 0.25, 0.205, 0.27, 0.15, 0x8dc5a6),
    leaves(0.17, 0.68, 0.025, 0.29, 0.235, 0.30, -0.12, 0x9bd3a9),
    leaves(0.015, 0.81, -0.045, 0.32, 0.23, 0.28, 0.08, 0xc7e7ac),
    leaves(-0.04, 0.71, 0.17, 0.205, 0.16, 0.20, -0.14, 0xafd9a7)
  ] : [
    stem(0.36, 0.04, 0, 0, 0.02),
    leaves(-0.045, 0.44, 0.015, 0.176, 0.33, 0.19, 0.09, 0x81bda7),
    leaves(0.074, 0.56, -0.006, 0.153, 0.335, 0.155, -0.12, 0x94c6b3),
    leaves(0.004, 0.78, -0.01, 0.167, 0.36, 0.164, 0.045, 0xb5debb)
  ]);
}

function meadowShrub(): THREE.BufferGeometry {
  return mergeGeometries([
    leaves(-0.105, 0.09, 0.015, 0.15, 0.13, 0.14, 0.2, 0xb1cf91),
    leaves(0.045, 0.13, -0.03, 0.17, 0.18, 0.17, -0.15, 0xc2dfa1),
    leaves(0.13, 0.065, 0.09, 0.12, 0.095, 0.12, -0.08, 0x9fca99)
  ]);
}

/** Five curved ribbons, each made of three double-sided triangles. */
export function meadowReeds(): THREE.BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < 5; i++) {
    const theta = i * 2.4, x = Math.cos(theta), z = Math.sin(theta);
    const h = [0.19, 0.28, 0.24, 0.17, 0.34][i];
    const edge = (r: number, y: number, w: number) => [x * r - z * w, h * y, z * r + x * w];
    const a = edge(0.036, 0, -0.017), b = edge(0.036, 0, 0.017);
    const c = edge(0.066, 0.65, -0.019), d = edge(0.066, 0.65, 0.019);
    points.push(...a, ...b, ...c, ...c, ...b, ...d, ...c, ...d, ...edge(0.23 - h * 0.38, 1, 0));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return shaded(g, 0x4c8372, 0xd6e69b);
}

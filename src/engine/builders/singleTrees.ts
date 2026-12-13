import * as THREE from 'three';
import {
  bakeTint,
  createWindMaterial,
  spindleCypressGeometry,
  staggeredBlossomGeometry,
  weepingWillowGeometry
} from './dreamVegetationBuilder';
import { meadowPlant } from './meadowPlants';

/*
 * Single trees under "Natur" (1×1). Each tree is one mesh with baked colours:
 * equal variants share their geometry and all trees of one shading share one
 * draw call, so a long avenue stays cheap.
 *
 * The order of the variant lists is fixed. A tree shows `seed % length`, and a
 * click on it (seed + 1) moves on to the next one. Append new variants only at
 * the end, or planted trees change their look.
 */

type Shading = 'canopy' | 'willow' | 'meadow';

interface TreeForm {
  shading: Shading;
  geometry: () => THREE.BufferGeometry;
  scale: [number, number, number];
}

/** Gives a meadow model (baked colours, no wind data) its sway: still at the foot, free above. */
function meadowTree(kind: 'pine' | 'cypress', tint: number): THREE.BufferGeometry {
  const g = meadowPlant(kind);
  bakeTint(g, tint);
  const pos = g.getAttribute('position');
  const meta = new Uint8Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    meta[i * 2 + 1] = Math.round(THREE.MathUtils.clamp((pos.getY(i) - 0.28) * 1.1, 0, 1) * 255);
  }
  g.setAttribute('aDreamMeta', new THREE.Uint8BufferAttribute(meta, 2, true));
  return g;
}

const CYPRESSES: TreeForm[] = [
  // Traumzypresse
  { shading: 'canopy', geometry: () => bakeTint(spindleCypressGeometry(), 0xe9f6ef), scale: [1.15, 1.25, 1.15] },
  // Tall, narrow green column
  { shading: 'canopy', geometry: () => spindleCypressGeometry(0x335a45, 0x97c79a), scale: [0.88, 1.48, 0.88] },
  // Soft-leaved sage cypress
  { shading: 'meadow', geometry: () => meadowTree('cypress', 0xf2f7e2), scale: [1.08, 1.12, 1.08] },
  // Full lilac cypress
  { shading: 'canopy', geometry: () => spindleCypressGeometry(0x5b5482, 0xcfc0ea), scale: [1.34, 1.08, 1.34] }
];

const PINES: TreeForm[] = [
  // Schirmpinie, as it grew on the meadows
  { shading: 'meadow', geometry: () => meadowTree('pine', 0xfff6dc), scale: [1.08, 1.08, 1.08] },
  // Tall blue pine
  { shading: 'meadow', geometry: () => meadowTree('pine', 0xb9d9ee), scale: [0.8, 1.45, 0.8] },
  // Broad, low lilac-silver pine
  { shading: 'meadow', geometry: () => meadowTree('pine', 0xdcc9ee).rotateY(Math.PI), scale: [1.28, 0.86, 1.28] }
];

const WILLOWS: TreeForm[] = [
  // Sage willow
  { shading: 'willow', geometry: () => bakeTint(weepingWillowGeometry(), 0xdff4e8), scale: [1.22, 1.24, 1.22] },
  // Tall silver-blue willow
  { shading: 'willow', geometry: () => weepingWillowGeometry(0x4a6b8a, 0xd5e8f6), scale: [1.0, 1.5, 1.0] },
  // Broad lilac-rosé willow
  { shading: 'willow', geometry: () => weepingWillowGeometry(0x765c86, 0xf3d3e7), scale: [1.34, 1.06, 1.34] }
];

/** Pastel crowns of the staggered blossom tree (Apricot, Rosé, Flieder). */
const STAGGERED_TINTS = [0xfad7b8, 0xf3c2d1, 0xd5c7ee];
export const STAGGERED_BLOSSOMS = STAGGERED_TINTS.length;

const materials = new Map<Shading, THREE.MeshStandardMaterial>();
function treeMaterial(shading: Shading): THREE.MeshStandardMaterial {
  let mat = materials.get(shading);
  if (!mat) {
    mat = shading === 'willow' ? createWindMaterial(0.034, 0.78, 'tree-willow', { roughness: 0.87 })
      : shading === 'canopy' ? createWindMaterial(0.022, 0.92, 'tree-canopy', { roughness: 0.88 })
      : createWindMaterial(0.02, 0.9, 'tree-meadow', { roughness: 0.92, flatShading: true });
    materials.set(shading, mat);
  }
  return mat;
}

const prototypes = new Map<string, THREE.BufferGeometry>();
function plant(kind: string, form: TreeForm): THREE.Group {
  let proto = prototypes.get(kind);
  if (!proto) prototypes.set(kind, proto = form.geometry().scale(...form.scale));
  const mesh = new THREE.Mesh(proto.clone(), treeMaterial(form.shading));
  mesh.userData.batchStatic = true;
  mesh.userData.instanceKind = `tree:${kind}`;
  mesh.castShadow = mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

function variantBuilder(name: string, forms: TreeForm[]) {
  const build = (seed: number): THREE.Group => {
    const variant = (seed >>> 0) % forms.length;
    return plant(`${name}:${variant}`, forms[variant]);
  };
  return Object.assign(build, { variants: forms.length });
}

export const buildCypressTreeMesh = variantBuilder('cypress', CYPRESSES);
export const buildPineTreeMesh = variantBuilder('pine', PINES);
export const buildWillowTreeMesh = variantBuilder('willow', WILLOWS);

export function buildStaggeredBlossomTree(index: number): THREE.Group {
  const tint = STAGGERED_TINTS[index];
  const group = plant(`blossom:${index}`, {
    shading: 'canopy', geometry: () => bakeTint(staggeredBlossomGeometry(), tint), scale: [1.15, 1.17, 1.15]
  });
  group.userData.petalEmitter = new THREE.Vector3(0, 0.82, 0);
  return group;
}

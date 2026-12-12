import * as THREE from 'three';
import { getBuildingDefinition } from './buildingRegistry';
import { buildShopModule } from './builders/shopModuleBuilder';
import { hasGardenPlants, meshBuilder, surrealMode } from './redesigns';
import { SHOP_TYPE, type ShopVariant } from './shopVariants';

/*
 * Small preview pictures for the build menu. Each model is
 * built once, rendered by a tiny offscreen renderer and kept as an image URL.
 * Pictures are made one at a time in idle moments; the renderer is released
 * again once nothing is waiting.
 */

const WIDTH = 168, HEIGHT = 124;
const cache = new Map<string, Promise<string>>();
const queue: (() => void)[] = [];
let renderer: THREE.WebGLRenderer | null = null;
let releaseTimer = 0;
let pumping = false;

function getRenderer(): THREE.WebGLRenderer {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(2);
    renderer.setSize(WIDTH, HEIGHT, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setClearColor(0x000000, 0);
  }
  return renderer;
}

function release(): void {
  renderer?.dispose();
  renderer?.forceContextLoss();
  renderer = null;
}

function render(type: string, designId?: string, shopVariant?: ShopVariant, softVegetation = true): string {
  const def = getBuildingDefinition(type);
  if (!def) return '';
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff3ea, 0x9ab48a, 1.15));
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.2);
  sun.position.set(-4, 7, 5);
  scene.add(sun);
  const group = type === SHOP_TYPE && shopVariant
    ? buildShopModule(0, 1, { shopVariants: [shopVariant] })
    : meshBuilder(def, designId, softVegetation)(0, 1);
  scene.add(group);

  try {
    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) return '';
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const distance = size.length() + 1;
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, distance * 3);
    camera.position.copy(center).add(new THREE.Vector3(-0.62, 0.65, 0.95).normalize().multiplyScalar(distance));
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const basis = camera.matrixWorld.elements;
    // Fit the projected bounds so low structures and tall rides both fill the card.
    const width = Math.abs(basis[0]) * size.x + Math.abs(basis[1]) * size.y + Math.abs(basis[2]) * size.z;
    const height = Math.abs(basis[4]) * size.x + Math.abs(basis[5]) * size.y + Math.abs(basis[6]) * size.z;
    const aspect = WIDTH / HEIGHT;
    const halfHeight = Math.max(width / aspect, height, 0.1) * 0.52;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.updateProjectionMatrix();

    const r = getRenderer();
    r.render(scene, camera);
    return r.domElement.toDataURL('image/png');
  } finally {
    group.traverse(obj => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
  }
}

function pump(): void {
  if (pumping) return;
  window.clearTimeout(releaseTimer);
  pumping = true;
  const step = () => {
    const job = queue.shift();
    if (!job) {
      pumping = false;
      releaseTimer = window.setTimeout(release, 4000);
      return;
    }
    job();
    window.setTimeout(step, 30);
  };
  window.setTimeout(step, 0);
}

/** An image URL showing the building as it appears in the current graphics mode. */
export function designThumbnail(
  type: string, surreal: boolean, designId?: string, shopVariant?: ShopVariant, softVegetation = true
): Promise<string> {
  const key = `${type}:${designId ?? ''}:${shopVariant ?? ''}:${surreal}:${hasGardenPlants(type) && softVegetation}`;
  let picture = cache.get(key);
  if (!picture) {
    picture = new Promise<string>(resolve => {
      queue.push(() => {
        if (surreal !== surrealMode()) {
          cache.delete(key);
          resolve('');
          return;
        }
        try {
          resolve(render(type, designId, shopVariant, softVegetation));
        } catch (error) {
          console.warn('Vorschaubild konnte nicht erstellt werden', key, error);
          resolve('');
        }
      });
      pump();
    });
    cache.set(key, picture);
  }
  return picture;
}

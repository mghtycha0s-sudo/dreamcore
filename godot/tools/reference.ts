import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { AdjacencyResolver } from '../../src/engine/AdjacencyResolver';
import { BUILDING_REGISTRY } from '../../src/engine/buildingRegistry';
import { sharedLampMaterial } from '../../src/engine/builders/buildingBuilders';
import { buildTerrainMeshes, createMoistureDataTexture, updateTerrainAndMoisture } from '../../src/engine/builders/terrainBuilder';
import { DEFAULT_GRAPHICS_OPTIONS, SceneManager, type GraphicsOption } from '../../src/engine/SceneManager';
import { cellIndex, WorldStateManager, TERRACE_STEP, type PlacedBuilding } from '../../src/state/worldState';

const district = new WorldStateManager().createStarterDiorama();
class ReferenceWorld extends WorldStateManager {
  override loadFromStorage() { return structuredClone(district); }
}

async function exportModels() {
  const root = new THREE.Group();
  const adjacency = new AdjacencyResolver(district);
  const materials = new Map<THREE.Material, THREE.Material>();
  const substitute = (material: THREE.Material) => {
    const existing = materials.get(material);
    if (existing) return existing;
    let copy: THREE.Material = material.clone();
    if (material === sharedLampMaterial) {
      copy.name = 'PilotLamp';
    } else if (material instanceof THREE.ShaderMaterial) {
      const fragment = material.fragmentShader;
      const glass = fragment.includes('rib') && material.transparent;
      const water = fragment.includes('uTime') && (fragment.includes('ripple') || fragment.includes('caustic'));
      copy = new THREE.MeshStandardMaterial({
        name: glass ? 'PilotGlass' : water ? 'PilotPool' : 'PilotGlow',
        color: glass ? 0x9bd6c7 : water ? 0x59cad7 : 0x906aa8,
        opacity: glass ? 0.6 : 1, transparent: glass, side: THREE.DoubleSide,
        roughness: 0.4, emissive: glass ? 0x000000 : 0x553370
      });
    } else if (copy instanceof THREE.MeshPhysicalMaterial && copy.transmission > 0) {
      copy.name = 'PilotTube';
      copy.transmission = 0;
      copy.transparent = true;
      copy.opacity = 0.72;
    }
    materials.set(material, copy);
    return copy;
  };
  const addModel = (b: PlacedBuilding, ctx = adjacency.contexts.get(b.id)) => {
    const model = ctx?.sections ? new THREE.Group() : BUILDING_REGISTRY[b.type].buildMesh(b.seed, b.level, ctx);
    for (const section of ctx?.sections ?? []) {
      const child = BUILDING_REGISTRY[section.type].buildMesh(b.seed, section.level, section.context);
      child.position.y = section.offset * TERRACE_STEP;
      model.add(child);
    }
    model.name = b.id;
    if (b.type === 'park_ferris_wheel') {
      model.children[1].name = 'Rotor';
      model.children.slice(2).forEach((pod, i) => { pod.name = `Gondola${i}`; });
    } else if (b.type === 'park_carousel') {
      model.children.at(-1)!.name = 'CarouselRotor';
    } else if (b.type === 'park_coaster') {
      model.children.slice(-3).forEach((car, i) => { car.name = `CoasterCar${i}`; });
    }
    model.traverse(node => {
      if (node instanceof THREE.Mesh) {
        node.material = Array.isArray(node.material) ? node.material.map(substitute) : substitute(node.material);
      }
    });
    root.add(model);
  };
  for (const b of district.buildings) {
    if (b.type !== 'dream_path' && !b.type.startsWith('park_slide_')) addModel(b);
  }
  for (const def of Object.values(BUILDING_REGISTRY)) {
    if (def.id === 'dream_path' || def.id.startsWith('park_slide_')) continue;
    for (let level = 1; level <= def.maxLevel; level++) {
      for (let variant = 0; variant < (def.supportsVariantCycle ? 3 : 1); variant++) {
        addModel({ id: `model_${def.id}_${level}_${variant}`, type: def.id,
          gridX: 0, gridZ: 0, level, rotation: 0, seed: 450 + variant });
      }
    }
  }
  return await new GLTFExporter().parseAsync(root, { binary: true }) as ArrayBuffer;
}

const registry = Object.fromEntries(Object.values(BUILDING_REGISTRY).map(def => [
  def.id, { ...def.footprint, label: def.label, category: def.category, rule: def.placementRule,
    stackable: def.stackable ?? false, variants: def.supportsVariantCycle ? 3 : 1, maxLevel: def.maxLevel }
]));
const camera = { target: [0.5, 0.2, 0.5], size: 36 / 1.35, yaw: -Math.PI / 4, distance: 68 };

function exportRelief() {
  const material = new THREE.MeshBasicMaterial();
  const { terrainMesh, waterMesh } = buildTerrainMeshes(material, material);
  const { texture, buffer } = createMoistureDataTexture();
  updateTerrainAndMoisture(terrainMesh.geometry, texture, buffer, district.waterMask, []);
  const relief = Array.from(terrainMesh.geometry.userData.dryRelief as Float32Array, y => Math.round(y * 1000));
  terrainMesh.geometry.dispose();
  waterMesh.geometry.dispose();
  material.dispose();
  texture.dispose();
  return relief;
}

function validateDistrict() {
  const occupied = new Map<number, string>();
  for (const b of district.buildings) {
    const { w, d } = registry[b.type];
    for (let z = 0; z < (b.rotation % 2 ? w : d); z++) {
      for (let x = 0; x < (b.rotation % 2 ? d : w); x++) {
        const index = cellIndex(b.gridX + x, b.gridZ + z);
        const other = occupied.get(index);
        if (other) throw new Error(`${b.id} overlaps ${other}`);
        occupied.set(index, b.id);
      }
    }
  }
}

let scene: SceneManager | undefined;
let world: ReferenceWorld;
function start() {
  if (scene) return;
  world = new ReferenceWorld();
  scene = new SceneManager(document.querySelector('#scene')!, world);
}
function setLook(mood: number, reduced: boolean, yaw = camera.yaw) {
  start();
  world.setAtmosphere({ timeOfDay: mood }, false);
  for (const option of Object.keys(DEFAULT_GRAPHICS_OPTIONS) as GraphicsOption[]) {
    scene!.setGraphicsOption(option, !reduced);
  }
  // The comparison harness sets the same orthographic camera in both engines.
  const rig = scene as unknown as {
    camera: THREE.OrthographicCamera;
    controls: { target: THREE.Vector3; update(): void };
    logicalCamPos: THREE.Vector3; logicalTarget: THREE.Vector3;
  };
  const offset = camera.distance / Math.sqrt(3);
  rig.controls.target.set(...camera.target as [number, number, number]);
  rig.camera.position.copy(rig.controls.target).add(new THREE.Vector3(
    Math.sin(yaw) * offset * Math.SQRT2, offset, Math.cos(yaw) * offset * Math.SQRT2
  ));
  rig.camera.zoom = 36 / camera.size;
  rig.camera.updateProjectionMatrix();
  rig.controls.update();
  rig.logicalCamPos.copy(rig.camera.position);
  rig.logicalTarget.copy(rig.controls.target);
}

Object.assign(window, { dreamcore: { district, registry, camera, validateDistrict, exportModels, exportRelief, setLook } });
if (!new URLSearchParams(location.search).has('tools')) setLook(0.5, false);

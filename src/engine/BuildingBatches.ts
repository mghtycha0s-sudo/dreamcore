import * as THREE from 'three';
import { colourFreeShaderHooks } from './shaders/cloudShadow';

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

/*
 * Draw-call budget. Builders merge primitives by material within a building
 * (StaticGeometryBatcher). Here those parts are submitted together for the whole
 * island, one BatchedMesh per shader:
 *
 * - Main pass: parts whose materials differ only in colour (the many pastel tints
 *   with the same stucco map, roughness and cloud-shadow hook) share one batch
 *   with a white copy of the material and the original colour per instance. The
 *   colours multiply the same way, so the picture is unchanged.
 * - Ambient occlusion and sun shadow: those passes ignore materials, so one proxy
 *   holds every building mesh they would draw (also the loose ones the builders
 *   keep separate, such as glows, glass and animated parts), following each
 *   original's world matrix and visibility every frame.
 *
 * The originals stay in the scene for picking, seats, rides and night-light anchors.
 */

const DEFAULT_ON_BEFORE_RENDER = THREE.Object3D.prototype.onBeforeRender;
const DEFAULT_ON_BEFORE_COMPILE = THREE.Material.prototype.onBeforeCompile;

/** The materials never draw colour: only their side matters, because the shadow pass reads it. */
const PROXY_MATERIALS = new Map<THREE.Side, THREE.MeshBasicMaterial>();
function proxyMaterial(side: THREE.Side): THREE.MeshBasicMaterial {
  let material = PROXY_MATERIALS.get(side);
  if (!material) PROXY_MATERIALS.set(side, material = new THREE.MeshBasicMaterial({ side }));
  return material;
}

/**
 * True where the shadow depth material is plain: no cut-out alpha, displacement, clipping
 * or custom depth. Then any merged copy of the geometry with the same side casts the same shadow.
 */
function plainShadowCaster(part: Part): boolean {
  const m = part.material as THREE.MeshStandardMaterial;
  return part.castShadow && !part.customDepthMaterial && !part.customDistanceMaterial
    && m.visible && !m.wireframe && m.shadowSide === null
    && !(m.displacementMap && m.displacementScale !== 0)
    && !(m.alphaTest > 0 && (m.alphaMap || m.map))
    && !(m.clipShadows && m.clippingPlanes?.length);
}

/** Built-in lit or unlit shading whose colour uniform multiplies like a batch colour. */
function tintable(m: THREE.Material): boolean {
  const builtIn = m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshLambertMaterial
    || m instanceof THREE.MeshPhongMaterial || m instanceof THREE.MeshBasicMaterial || m instanceof THREE.MeshToonMaterial;
  return builtIn && (m.onBeforeCompile === DEFAULT_ON_BEFORE_COMPILE || colourFreeShaderHooks.has(m));
}

const functionIds = new WeakMap<object, number>();
let nextFunctionId = 0;
const SIGNATURE_SKIP = new Set([
  'uuid', 'id', 'name', 'color', 'version', '_listeners', 'onBeforeCompile', 'customProgramCacheKey'
]);

function signatureValue(value: unknown): unknown {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return value;
  if (typeof value === 'function') {
    let id = functionIds.get(value);
    if (id === undefined) functionIds.set(value, id = nextFunctionId++);
    return `fn${id}`;
  }
  const v = value as { isColor?: boolean; isTexture?: boolean; uuid?: string; toArray?: () => number[] };
  if (v.isColor) return v.toArray!();
  if (v.isTexture) return v.uuid;
  return JSON.stringify(value);
}

/** Equal for materials that compile to the same program and differ at most in colour. */
function materialSignature(m: THREE.Material): string {
  if (!tintable(m)) return `own:${m.uuid}`;
  const props: Record<string, unknown> = {};
  for (const key of Object.keys(m)) {
    if (!SIGNATURE_SKIP.has(key)) props[key] = signatureValue((m as unknown as Record<string, unknown>)[key]);
  }
  return `${m.type}|${m.customProgramCacheKey()}|${JSON.stringify(props)}`;
}

/** BatchedMesh needs every geometry to carry the same attributes, with or without index. */
function attributeSignature(geometry: THREE.BufferGeometry): string {
  const names = Object.keys(geometry.attributes).sort();
  return names.map(name => {
    const a = geometry.attributes[name] as THREE.BufferAttribute;
    return `${name}:${a.itemSize}:${a.normalized ? 1 : 0}`;
  }).join(',') + (geometry.index ? '|i' : '|n');
}

function plainAttributes(geometry: THREE.BufferGeometry): boolean {
  for (const name in geometry.attributes) {
    if ((geometry.attributes[name] as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return false;
  }
  return !geometry.index || !(geometry.index as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute;
}

/** The occlusion pass also follows the visual displacement of architecture. */
function slimGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const slim = new THREE.BufferGeometry();
  slim.setAttribute('position', source.attributes.position);
  slim.setAttribute('normal', source.attributes.normal);
  if (source.attributes.aPrismaBase) slim.setAttribute('aPrismaBase', source.attributes.aPrismaBase);
  if (source.index) slim.setIndex(source.index);
  return slim;
}

/** A mesh the proxies can stand in for: plain geometry drawn whole, posed by its matrix alone. */
function proxyable(part: Part): boolean {
  const g = part.geometry;
  return !!g.attributes.position && !!g.attributes.normal && plainAttributes(g);
}

function liveProxyable(node: THREE.Object3D): node is Part {
  if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh || node instanceof THREE.BatchedMesh
    || node instanceof THREE.SkinnedMesh) return false;
  const part = node as Part;
  const g = part.geometry;
  return !Array.isArray(part.material)
    && part.onBeforeRender === DEFAULT_ON_BEFORE_RENDER
    && !g.morphAttributes.position && g.drawRange.start === 0 && g.drawRange.count === Infinity
    && proxyable(part);
}

function positionVersion(geometry: THREE.BufferGeometry): number {
  return (geometry.attributes.position as THREE.BufferAttribute).version;
}

function geometryKey(part: Part): string {
  const kind = part.userData.instanceKind as string | undefined;
  // Reuse a prototype across a terrace, keeping the anchor of each level.
  return kind ? `kind:${kind}/${part.geometry.attributes.aPrismaBase?.getX(0) ?? 0}` : part.geometry.uuid;
}

/** Whether the original would be drawn at all (the proxies skip it when not). */
function shownInScene(part: Part): boolean {
  if (!part.material.visible) return false;
  for (let o: THREE.Object3D | null = part; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** Proxy batches hold position and normals only, so their layout is all that must match. */
function slimKey(part: Part): string {
  const { position, normal } = part.geometry.attributes as Record<string, THREE.BufferAttribute>;
  return `${position.itemSize}${position.normalized ? 1 : 0}${normal.itemSize}${normal.normalized ? 1 : 0}${part.geometry.index ? 'i' : 'n'}`;
}

interface Slot {
  instance: number;
  geometry: string;
  pose: THREE.Matrix4;
  /** Follows the original's visibility and geometry (loose meshes); batched parts are hidden for good. */
  live: boolean;
  shown: boolean;
  version: number;
}

interface Capacity { instances: number; vertices: number; indices: number }

function capacityFor(parts: Part[]): Capacity {
  const seen = new Set<string>();
  let vertices = 0, indices = 0;
  for (const part of parts) {
    const key = geometryKey(part);
    if (seen.has(key)) continue;
    seen.add(key);
    vertices += part.geometry.attributes.position.count;
    indices += part.geometry.index?.count ?? 0;
  }
  // Headroom, so placing a few buildings appends instead of rebuilding
  return {
    instances: Math.ceil(parts.length * 1.3) + 16,
    vertices: Math.ceil(vertices * 1.3) + 512,
    indices: indices > 0 ? Math.ceil(indices * 1.3) + 1536 : 0
  };
}

class DrawBatch {
  readonly mesh: THREE.BatchedMesh;
  readonly slots = new Map<Part, Slot>();
  private geometries = new Map<string, { id: number; users: number; version: number }>();
  /** Tinted batches: member material → the colour last written for its instances. */
  private tints: Map<THREE.Material, { colour: THREE.Color; parts: Set<Part> }> | null = null;
  private source: THREE.Material;

  constructor(
    parts: Part[],
    private slim: boolean,
    material: THREE.Material,
    tinted: boolean
  ) {
    const cap = capacityFor(parts);
    this.source = material;
    let drawMaterial = material;
    if (tinted) {
      const white = material.clone() as THREE.MeshStandardMaterial;
      white.onBeforeCompile = material.onBeforeCompile;
      white.customProgramCacheKey = material.customProgramCacheKey;
      white.color.set(0xffffff);
      drawMaterial = white;
      this.tints = new Map();
    }
    this.mesh = new THREE.BatchedMesh(cap.instances, cap.vertices, cap.indices, drawMaterial);
    this.mesh.sortObjects = false;
    this.mesh.frustumCulled = false;
  }

  get tinted(): boolean {
    return this.tints !== null;
  }

  get material(): THREE.Material {
    return this.source;
  }

  /** False when the batch is full or cannot take this part: rebuild it then. */
  add(part: Part, live: boolean): boolean {
    if (!this.tints && !this.slim && part.material !== this.source) return false;
    const key = geometryKey(part);
    let geometry = this.geometries.get(key);
    try {
      if (!geometry) {
        const source = this.slim ? slimGeometry(part.geometry) : part.geometry;
        geometry = { id: this.mesh.addGeometry(source), users: 0, version: positionVersion(part.geometry) };
        this.geometries.set(key, geometry);
      }
      const instance = this.mesh.addInstance(geometry.id);
      geometry.users++;
      this.slots.set(part, {
        instance, geometry: key, pose: new THREE.Matrix4().set(NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
        live, shown: true, version: positionVersion(part.geometry)
      });
    } catch {
      return false;
    }
    if (this.tints) {
      const colour = (part.material as THREE.MeshStandardMaterial).color;
      let tint = this.tints.get(part.material);
      if (!tint) this.tints.set(part.material, tint = { colour: colour.clone(), parts: new Set() });
      tint.parts.add(part);
      this.mesh.setColorAt(this.slots.get(part)!.instance, colour);
    }
    return true;
  }

  remove(part: Part): void {
    const slot = this.slots.get(part);
    if (!slot) return;
    this.slots.delete(part);
    this.mesh.deleteInstance(slot.instance);
    const geometry = this.geometries.get(slot.geometry)!;
    if (--geometry.users === 0) {
      this.mesh.deleteGeometry(geometry.id);
      this.geometries.delete(slot.geometry);
    }
    const tint = this.tints?.get(part.material);
    if (tint) {
      tint.parts.delete(part);
      if (tint.parts.size === 0) this.tints!.delete(part.material);
    }
  }

  /** Copies poses (and for loose meshes visibility and edited geometry) from the originals. */
  follow(): boolean {
    const mesh = this.mesh;
    for (const [part, slot] of this.slots) {
      const pose = part.matrixWorld;
      if (!slot.pose.equals(pose)) {
        slot.pose.copy(pose);
        mesh.setMatrixAt(slot.instance, pose);
      }
      if (!slot.live) continue;
      const shown = shownInScene(part);
      if (shown !== slot.shown) {
        slot.shown = shown;
        mesh.setVisibleAt(slot.instance, shown);
      }
      const version = positionVersion(part.geometry);
      if (version !== slot.version) {
        slot.version = version;
        const geometry = this.geometries.get(slot.geometry)!;
        if (geometry.version !== version) {
          geometry.version = version;
          try {
            mesh.setGeometryAt(geometry.id, this.slim ? slimGeometry(part.geometry) : part.geometry);
          } catch {
            return false; // grew past its reserved space
          }
        }
      }
    }
    if (this.tints) {
      for (const [material, tint] of this.tints) {
        const colour = (material as THREE.MeshStandardMaterial).color;
        if (tint.colour.equals(colour)) continue;
        tint.colour.copy(colour);
        for (const part of tint.parts) mesh.setColorAt(this.slots.get(part)!.instance, colour);
      }
      // Values the scene may change at runtime (the signature matched when they joined)
      const from = this.source as THREE.MeshStandardMaterial;
      const to = mesh.material as THREE.MeshStandardMaterial;
      to.visible = from.visible;
      to.opacity = from.opacity;
      if (from.emissive) {
        to.emissive.copy(from.emissive);
        to.emissiveIntensity = from.emissiveIntensity;
      }
    }
    return true;
  }

  dispose(): void {
    this.mesh.dispose();
    if (this.tints) (this.mesh.material as THREE.Material).dispose();
  }
}

type Factory = (parts: Part[]) => DrawBatch;

const createMain: Factory = parts => {
  const first = parts[0];
  const tinted = new Set(parts.map(p => p.material)).size > 1;
  const batch = new DrawBatch(parts, false, first.material, tinted);
  batch.mesh.castShadow = first.castShadow;
  batch.mesh.receiveShadow = first.receiveShadow;
  return batch;
};

const createOcclusionProxy: Factory = parts => {
  const batch = new DrawBatch(parts, true, proxyMaterial(THREE.FrontSide), false);
  batch.mesh.visible = false;
  batch.mesh.castShadow = false;
  batch.mesh.receiveShadow = false;
  batch.mesh.userData.aoOnly = true;
  return batch;
};

const createShadowProxy: Factory = parts => {
  const batch = new DrawBatch(parts, true, proxyMaterial(parts[0].material.side), false);
  batch.mesh.visible = false;
  batch.mesh.castShadow = true;
  batch.mesh.receiveShadow = false;
  return batch;
};

export class BuildingBatches {
  readonly root = new THREE.Group();
  /** One batch per shader (material signature, shadow flags, attribute layout). */
  private groups = new Map<string, DrawBatch>();
  /** Stand-ins for the ambient-occlusion normals: every mesh that pass would draw. */
  private aoGroups = new Map<string, DrawBatch>();
  /** Stand-ins for the sun shadow map, per side: every plain shadow caster. */
  private shadowGroups = new Map<string, DrawBatch>();
  private shadowStandIns: THREE.Object3D[] = [];
  private liveShadowCasters: Part[] = [];
  private liveShadowWasVisible: boolean[] = [];
  private aoProxied = new Set<Part>();
  private liveParts = new Set<Part>();

  sync(buildings: THREE.Group): void {
    const signatures = new Map<THREE.Material, string>();
    const signature = (m: THREE.Material) => {
      let s = signatures.get(m);
      if (s === undefined) signatures.set(m, s = materialSignature(m));
      return s;
    };
    const main = new Map<string, Part[]>();
    const live: Part[] = [];
    const liveAo = new Set<Part>();
    const push = (map: Map<string, Part[]>, key: string, part: Part) => {
      const list = map.get(key);
      if (list) list.push(part);
      else map.set(key, [part]);
    };

    for (const owner of buildings.children) {
      const walk = (node: THREE.Object3D, underNoAO: boolean) => {
        const noAO = underNoAO || !!node.userData.noAO;
        if (node instanceof THREE.Mesh) {
          const part = node as Part;
          if (part.userData.instanceKind || part.userData.batchStatic) {
            push(main, [signature(part.material), part.castShadow, part.receiveShadow, attributeSignature(part.geometry)].join('/'), part);
            part.visible = false;
          } else if (liveProxyable(part)) {
            live.push(part);
            if (!noAO) liveAo.add(part);
          }
        }
        for (const child of node.children) walk(child, noAO);
      };
      walk(owner, false);
    }

    const ao = new Map<string, Part[]>();
    const shadow = new Map<string, Part[]>();
    const aoReady = new Set<string>();
    const shadowReady = new Set<string>();
    for (const [key, parts] of main) {
      // A batch leaves a pass only when the proxy can stand in for all of its parts
      if (parts.every(proxyable)) {
        aoReady.add(key);
        for (const part of parts) push(ao, slimKey(part), part);
        if (parts.every(plainShadowCaster)) {
          shadowReady.add(key);
          for (const part of parts) push(shadow, `${part.material.side}/${slimKey(part)}`, part);
        }
      }
    }
    const liveShadow: Part[] = [];
    for (const part of live) {
      if (liveAo.has(part)) push(ao, slimKey(part), part);
      if (plainShadowCaster(part)) {
        push(shadow, `${part.material.side}/${slimKey(part)}`, part);
        liveShadow.push(part);
      }
    }
    this.liveParts = new Set(live);

    this.reconcile(this.groups, main, createMain);
    this.reconcile(this.aoGroups, ao, createOcclusionProxy);
    this.reconcile(this.shadowGroups, shadow, createShadowProxy);

    // Real batches leave those passes wherever a proxy stands in for them
    this.shadowStandIns.length = 0;
    for (const [key, batch] of this.groups) {
      batch.mesh.userData.noAO = aoReady.has(key);
      if (shadowReady.has(key)) this.shadowStandIns.push(batch.mesh);
    }
    for (const part of this.aoProxied) if (!liveAo.has(part)) delete part.userData.aoProxied;
    for (const part of liveAo) part.userData.aoProxied = true;
    this.aoProxied = liveAo;
    this.liveShadowCasters = liveShadow;
  }

  /** Brings a set of batches in line with the wanted parts, appending where there is room. */
  private reconcile(batches: Map<string, DrawBatch>, wanted: Map<string, Part[]>, create: Factory): void {
    for (const [key, batch] of batches) {
      const parts = wanted.get(key);
      let keep = !!parts;
      if (parts) {
        const want = new Set(parts);
        for (const part of [...batch.slots.keys()]) if (!want.has(part)) batch.remove(part);
        // A batch drawn with its own material turns tinted once a second colour joins
        for (const part of parts) {
          if (!batch.slots.has(part) && !batch.add(part, this.liveParts.has(part))) {
            keep = false;
            break;
          }
        }
      }
      if (keep) {
        wanted.delete(key);
        continue;
      }
      this.root.remove(batch.mesh);
      batch.dispose();
      batches.delete(key);
    }
    for (const [key, parts] of wanted) this.build(batches, key, parts, create);
  }

  private build(batches: Map<string, DrawBatch>, key: string, parts: Part[], create: Factory): void {
    const batch = create(parts);
    for (const part of parts) {
      if (!batch.add(part, this.liveParts.has(part))) {
        // Cannot happen with the capacity computed above; leave these parts to draw themselves
        console.warn(`[BuildingBatches] ${key} does not fit its batch`);
        batch.dispose();
        if (create === createMain) for (const p of parts) p.visible = true;
        return;
      }
    }
    this.root.add(batch.mesh);
    batches.set(key, batch);
  }

  /** Called around the sun shadow map render: proxies draw the casters instead of their batches. */
  setShadowPass(on: boolean): void {
    for (const mesh of this.shadowStandIns) mesh.visible = !on;
    for (const batch of this.shadowGroups.values()) batch.mesh.visible = on;
    const casters = this.liveShadowCasters;
    if (on) {
      for (let i = 0; i < casters.length; i++) {
        this.liveShadowWasVisible[i] = casters[i].visible;
        casters[i].visible = false;
      }
    } else {
      for (let i = 0; i < casters.length; i++) casters[i].visible = this.liveShadowWasVisible[i] ?? casters[i].visible;
    }
  }

  update(): void {
    const sets: [Map<string, DrawBatch>, Factory][] = [
      [this.groups, createMain], [this.aoGroups, createOcclusionProxy], [this.shadowGroups, createShadowProxy]
    ];
    for (const [batches, create] of sets) {
      for (const [key, batch] of batches) {
        if (batch.follow()) continue;
        // A loose mesh grew its geometry past its reserved space: build this batch afresh
        const parts = [...batch.slots.keys()];
        this.root.remove(batch.mesh);
        batch.dispose();
        batches.delete(key);
        this.build(batches, key, parts, create);
        batches.get(key)?.follow();
      }
    }
  }

  dispose(): void {
    for (const batches of [this.groups, this.aoGroups, this.shadowGroups]) {
      for (const batch of batches.values()) batch.dispose();
      batches.clear();
    }
    for (const part of this.aoProxied) delete part.userData.aoProxied;
    this.aoProxied.clear();
    this.shadowStandIns.length = 0;
    this.liveShadowCasters = [];
    this.root.clear();
  }
}

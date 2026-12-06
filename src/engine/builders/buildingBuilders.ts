import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { N, E, S, W, type AdjacencyContext } from '../AdjacencyResolver';
import { createRng } from '../../utils/prng';
import {
  applyWorldProportionalUVs,
  getPixelTexture
} from '../textures/pixelTextureFactory';

// Consistent world-space texel density (~0.95 repeats per world unit = ~30 crisp pixel texels per tile)
const STONE_UV_SCALE = 0.95;
const WOOD_UV_SCALE = 1.35;
const CLOTH_UV_SCALE = 1.5;

// Lazily initialized shared pixel-textured materials (created once, shared across all buildings)
let matsInitialized = false;
let matSandstone!: THREE.MeshStandardMaterial;
let matSandstoneDark!: THREE.MeshStandardMaterial;
let matTuraLimestone!: THREE.MeshStandardMaterial;
let matLimestoneCap!: THREE.MeshStandardMaterial;
let matMudbrick!: THREE.MeshStandardMaterial;
let matMudbrickWarm!: THREE.MeshStandardMaterial;
let matWoodPlanks!: THREE.MeshStandardMaterial;
let matWoodDark!: THREE.MeshStandardMaterial;
let matStripedCloth!: THREE.MeshStandardMaterial;
let matTerracottaCloth!: THREE.MeshStandardMaterial;
let matOchreCloth!: THREE.MeshStandardMaterial;
let matTealCloth!: THREE.MeshStandardMaterial;
let matBrazierFire!: THREE.MeshStandardMaterial;

export const sharedWindowMaterial = new THREE.MeshStandardMaterial({
  color: 0x352316,
  emissive: 0xffa84c,
  emissiveIntensity: 0.0,
  roughness: 0.65,
  flatShading: true
});

export function getSharedBuildingMaterials() {
  if (!matsInitialized) {
    const texSandstone = getPixelTexture('sandstoneBlock');
    const texLimestone = getPixelTexture('turaLimestone');
    const texMudbrick = getPixelTexture('mudbrickPlaster');
    const texWood = getPixelTexture('woodPlanks');
    const texFabric = getPixelTexture('stripedFabric');

    matSandstone = new THREE.MeshStandardMaterial({
      map: texSandstone,
      color: 0xf4e8d4,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true
    });

    matSandstoneDark = new THREE.MeshStandardMaterial({
      map: texSandstone,
      color: 0xd1b894,
      roughness: 0.9,
      metalness: 0.02,
      flatShading: true
    });

    matTuraLimestone = new THREE.MeshStandardMaterial({
      map: texLimestone,
      color: 0xfaf3e4,
      roughness: 0.78,
      metalness: 0.02,
      flatShading: true
    });

    // Subtle weathered stone capstone material (no bright yellow gold or bloom!)
    matLimestoneCap = new THREE.MeshStandardMaterial({
      map: texLimestone,
      color: 0xe6d6b8,
      roughness: 0.74,
      metalness: 0.04,
      flatShading: true
    });

    matMudbrick = new THREE.MeshStandardMaterial({
      map: texMudbrick,
      color: 0xf5ead8,
      roughness: 0.92,
      metalness: 0.01,
      flatShading: true
    });

    matMudbrickWarm = new THREE.MeshStandardMaterial({
      map: texMudbrick,
      color: 0xe6d2b5,
      roughness: 0.92,
      metalness: 0.01,
      flatShading: true
    });

    matWoodPlanks = new THREE.MeshStandardMaterial({
      map: texWood,
      color: 0xf2e4d0,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true
    });

    matWoodDark = new THREE.MeshStandardMaterial({
      map: texWood,
      color: 0xb89672,
      roughness: 0.9,
      metalness: 0.02,
      flatShading: true
    });

    matStripedCloth = new THREE.MeshStandardMaterial({
      map: texFabric,
      color: 0xffffff,
      roughness: 0.84,
      side: THREE.DoubleSide,
      flatShading: true
    });

    matTerracottaCloth = new THREE.MeshStandardMaterial({
      map: texFabric,
      color: 0xe28f79,
      roughness: 0.84,
      side: THREE.DoubleSide,
      flatShading: true
    });

    matOchreCloth = new THREE.MeshStandardMaterial({
      map: texFabric,
      color: 0xf0ca86,
      roughness: 0.84,
      side: THREE.DoubleSide,
      flatShading: true
    });

    matTealCloth = new THREE.MeshStandardMaterial({
      map: texFabric,
      color: 0x8bc2ba,
      roughness: 0.84,
      side: THREE.DoubleSide,
      flatShading: true
    });

    matBrazierFire = new THREE.MeshStandardMaterial({
      map: texLimestone,
      color: 0xff8533,
      emissive: 0xff6e1a,
      emissiveIntensity: 1.5,
      roughness: 0.4,
      flatShading: true
    });

    matsInitialized = true;
  }

  return {
    matSandstone,
    matSandstoneDark,
    matTuraLimestone,
    matLimestoneCap,
    matMudbrick,
    matMudbrickWarm,
    matWoodPlanks,
    matWoodDark,
    matStripedCloth,
    matTerracottaCloth,
    matOchreCloth,
    matTealCloth,
    matBrazierFire
  };
}

/**
 * Helper that collects static primitives per material, applies local transform first,
 * generates exact world-proportional UVs, and merges into one low-draw-call Mesh per material.
 */
export class StaticGeometryBatcher {
  private repeated: THREE.Mesh[] = [];
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private tmpMat = new THREE.Matrix4();
  private tmpQuat = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler();
  private tmpPos = new THREE.Vector3();
  private tmpScale = new THREE.Vector3(1, 1, 1);

  public add(
    material: THREE.Material,
    geometry: THREE.BufferGeometry,
    opts: {
      pos?: [number, number, number];
      rot?: [number, number, number];
      scale?: [number, number, number];
      uvScale?: number;
    } = {}
  ): void {
    const pos = opts.pos ?? [0, 0, 0];
    const rot = opts.rot ?? [0, 0, 0];
    const scale = opts.scale ?? [1, 1, 1];
    const uvScale = opts.uvScale ?? STONE_UV_SCALE;

    this.tmpPos.set(pos[0], pos[1], pos[2]);
    this.tmpEuler.set(rot[0], rot[1], rot[2]);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.tmpScale.set(scale[0], scale[1], scale[2]);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);

    const baked = applyWorldProportionalUVs(geometry.clone().applyMatrix4(this.tmpMat), uvScale);
    geometry.dispose();

    // Strip any extra attributes (like tangent) so mergeGeometries always has identical [position, normal, uv]
    for (const key of Object.keys(baked.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        baked.deleteAttribute(key);
      }
    }

    const list = this.buckets.get(material);
    if (list) {
      list.push(baked);
    } else {
      this.buckets.set(material, [baked]);
    }
  }

  // Keep a pickable local mesh for previews and moving buildings. The scene
  // draws equal prototypes together, with each original world transform.
  public addRepeated(material: THREE.Material, geometry: THREE.BufferGeometry, opts: {
    pos: [number, number, number]; rot?: [number, number, number]; uvScale?: number;
  }): void {
    const primitive = geometry as THREE.BufferGeometry & { parameters: object };
    const density = opts.uvScale ?? STONE_UV_SCALE;
    const mesh = new THREE.Mesh(applyWorldProportionalUVs(geometry, density), material);
    mesh.userData.instanceKind = JSON.stringify([geometry.type, primitive.parameters, density]);
    mesh.position.set(...opts.pos);
    if (opts.rot) mesh.rotation.set(...opts.rot);
    mesh.castShadow = mesh.receiveShadow = true;
    this.repeated.push(mesh);
  }

  public flushInto(target: THREE.Group): void {
    for (const mesh of this.repeated) target.add(mesh);
    this.repeated.length = 0;
    for (const [mat, geos] of this.buckets.entries()) {
      if (geos.length === 0) continue;
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (geos.length > 1) {
        for (const g of geos) g.dispose();
      }
      if (merged) {
        const mesh = new THREE.Mesh(merged, mat);
        mesh.userData.batchStatic = true;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        target.add(mesh);
      }
    }
    this.buckets.clear();
  }
}

export const PAVING_HEIGHT = 0.035;
const pavingMaterials: THREE.MeshStandardMaterial[] = [];
const pavingTints = [0xfff6e5, 0xf1dfc7, 0xffe6c6, 0xf4eee2];

export function pavingMaterial(variant = 0): THREE.MeshStandardMaterial {
  return pavingMaterials[variant] ??= new THREE.MeshStandardMaterial({
    map: getPixelTexture('sandstonePaving'), color: pavingTints[variant], roughness: 0.94
  });
}

function addMonumentApron(group: THREE.Group, size: number, adjacency?: AdjacencyContext): void {
  if (!adjacency?.pavedNeighborMask) return;
  const geo = applyWorldProportionalUVs(new THREE.BoxGeometry(size, PAVING_HEIGHT, size), 1);
  // Even footprints are centered on a grid corner; paths are centered on a tile.
  if (size % 2 === 0) {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) + 0.5);
  }
  const apron = new THREE.Mesh(geo, pavingMaterial());
  apron.position.y = PAVING_HEIGHT / 2;
  apron.rotation.y = adjacency.rotation * Math.PI / 2;
  apron.receiveShadow = true;
  apron.userData.batchStatic = true;
  group.add(apron);
}

function makeClothMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material
): THREE.Mesh {
  const uvGeo = applyWorldProportionalUVs(geo, CLOTH_UV_SCALE);
  const m = new THREE.Mesh(uvGeo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

type Point3 = [number, number, number];

function addBeam(batch: StaticGeometryBatcher, material: THREE.Material,
  from: Point3, to: Point3, width: number, depth = width): void {
  const start = new THREE.Vector3(...from);
  const delta = new THREE.Vector3(...to).sub(start);
  const geometry = new THREE.BoxGeometry(width, delta.length(), depth);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), delta.normalize()
  ));
  batch.add(material, geometry, {
    pos: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
    uvScale: WOOD_UV_SCALE
  });
}

function edgeDirection(side: number) {
  return { dx: Number(side === E) - Number(side === W), dz: Number(side === S) - Number(side === N) };
}

/**
 * Lehmhaus (1x1, land):
 * Warm granular mudbrick plaster walls, rooftop parapet, exterior staircase/ladder, striped awning & night windows.
 */
export function buildMudHouseMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const m = getSharedBuildingMaterials();
  const clothChoices = [m.matStripedCloth, m.matTerracottaCloth, m.matOchreCloth, m.matTealCloth];
  const wallMat = rng() > 0.45 ? m.matMudbrick : m.matMudbrickWarm;
  const clothMat = clothChoices[Math.floor(rng() * clothChoices.length)];

  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();

  const h = 0.56 + rng() * 0.2;
  const w = 0.70 + rng() * 0.06;
  const d = 0.68 + rng() * 0.06;

  // Sandstone plinth
  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(w + 0.08, 0.08, d + 0.08), {
    pos: [0, 0.04, 0]
  });

  // Slightly battered mudbrick main block
  const rBot = Math.max(w, d) * 0.72;
  const rTop = rBot * 0.92;
  batch.add(wallMat, new THREE.CylinderGeometry(rTop, rBot, h, 4), {
    pos: [0, 0.08 + h * 0.5, 0],
    rot: [0, Math.PI * 0.25, 0],
    scale: [w / Math.max(w, d), 1, d / Math.max(w, d)]
  });

  // Optional upper mudbrick tower room or mud dome (inspired by reference oasis houses!)
  const variant = rng();
  const roofY = 0.08 + h;
  if (adjacency?.isLocalSeedPeak) {
    // Set-back upper storey and open wind scoop on its roof.
    const top = roofY + 0.42;
    batch.add(wallMat, new THREE.BoxGeometry(0.52, 0.42, 0.47), {
      pos: [-0.06, roofY + 0.21, -0.07]
    });
    batch.add(m.matSandstone, new THREE.BoxGeometry(0.56, 0.046, 0.5), {
      pos: [-0.06, top, -0.07]
    });
    for (const x of [-0.14, 0.02]) {
      batch.add(wallMat, new THREE.BoxGeometry(0.03, 0.16, 0.17), { pos: [x, top + 0.08, -0.13] });
    }
    batch.add(m.matWoodDark, new THREE.BoxGeometry(0.14, 0.12, 0.03), { pos: [-0.06, top + 0.07, -0.20] });
    batch.add(m.matWoodPlanks, new THREE.BoxGeometry(0.23, 0.035, 0.23), {
      pos: [-0.06, top + 0.16, -0.13], rot: [-0.38, 0, 0]
    });
    for (const x of [0.085, 0.19]) {
      addBeam(batch, m.matWoodDark, [x, roofY, 0.26], [x, top + 0.05, 0.16], 0.018);
    }
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      batch.add(m.matWoodPlanks, new THREE.BoxGeometry(0.12, 0.016, 0.016), {
        pos: [0.137, roofY + 0.47 * t, 0.26 - 0.1 * t]
      });
    }
  } else if (variant > 0.48) {
    const h2 = 0.28 + rng() * 0.1;
    batch.add(wallMat, new THREE.BoxGeometry(w * 0.52, h2, d * 0.52), {
      pos: [-w * 0.14, 0.08 + h + h2 * 0.5 - 0.02, -d * 0.12]
    });
    batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.09, 0.1, 0.03), {
      pos: [-w * 0.14, 0.08 + h + h2 * 0.52, -d * 0.12 + d * 0.26 + 0.01]
    });
  } else if (variant < 0.22) {
    // Traditional low mudbrick bread/storage dome on roof
    batch.add(m.matMudbrickWarm, new THREE.SphereGeometry(0.17, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5), {
      pos: [-0.1, 0.08 + h, -0.08]
    });
  }

  // Rooftop parapet walls
  const rw = w * 0.92;
  const rd = d * 0.92;
  const pt = 0.055;
  const ph = 0.075;

  batch.add(m.matSandstone, new THREE.BoxGeometry(rw, ph, pt), {
    pos: [0, roofY + ph * 0.4, rd * 0.5 - pt * 0.5]
  });
  batch.add(m.matSandstone, new THREE.BoxGeometry(rw, ph, pt), {
    pos: [0, roofY + ph * 0.4, -rd * 0.5 + pt * 0.5]
  });
  batch.add(m.matSandstone, new THREE.BoxGeometry(pt, ph, rd), {
    pos: [-rw * 0.5 + pt * 0.5, roofY + ph * 0.4, 0]
  });
  batch.add(m.matSandstone, new THREE.BoxGeometry(pt, ph, rd), {
    pos: [rw * 0.5 - pt * 0.5, roofY + ph * 0.4, 0]
  });

  // Projecting roof timber beams
  for (let i = -1; i <= 1; i++) {
    batch.add(m.matWoodDark, new THREE.BoxGeometry(0.038, 0.038, rd + 0.12), {
      pos: [i * 0.2, roofY - 0.04, 0],
      uvScale: WOOD_UV_SCALE
    });
  }

  // Doorway & wooden door
  batch.add(m.matSandstone, new THREE.BoxGeometry(0.21, 0.31, 0.06), {
    pos: [-0.08, 0.23, d * 0.48]
  });
  batch.add(m.matWoodDark, new THREE.BoxGeometry(0.14, 0.25, 0.07), {
    pos: [-0.08, 0.21, d * 0.49],
    uvScale: WOOD_UV_SCALE
  });

  // Night windows
  batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.11, 0.13, 0.05), {
    pos: [0.16, 0.34, d * 0.47]
  });
  batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.05, 0.12, 0.11), {
    pos: [w * 0.47, 0.36, -0.05]
  });

  // Awning support poles + wooden roof ladder
  for (const sx of [-0.11, 0.23]) {
    batch.add(m.matWoodPlanks, new THREE.CylinderGeometry(0.014, 0.016, 0.38, 5), {
      pos: [sx, 0.22, d * 0.65],
      uvScale: WOOD_UV_SCALE
    });
  }

  const ladderH = h + 0.14;
  for (const rz of [-0.055, 0.055]) {
    batch.add(m.matWoodPlanks, new THREE.BoxGeometry(0.025, ladderH, 0.025), {
      pos: [-w * 0.5 - 0.03, 0.06 + ladderH * 0.5, 0.08 + rz],
      rot: [0, 0, -0.13],
      uvScale: WOOD_UV_SCALE
    });
  }
  for (let r = 1; r <= 5; r++) {
    const ry = (r / 6) * ladderH;
    batch.add(m.matWoodPlanks, new THREE.BoxGeometry(0.024, 0.02, 0.11), {
      pos: [-w * 0.5 - 0.05 + ry * 0.13, 0.06 + ry, 0.08],
      uvScale: WOOD_UV_SCALE
    });
  }

  for (const { side, ownsEdge } of adjacency?.contacts ?? []) {
    const { dx, dz } = edgeDirection(side);
    // Each half-bridge rises from its own roof to the same landing height on the seam.
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4;
      const distance = 0.31 + 0.19 * t;
      batch.add(m.matWoodPlanks, new THREE.BoxGeometry(0.16, 0.033, 0.046), {
        pos: [dx * distance, THREE.MathUtils.lerp(roofY + ph, 0.83, t), dz * distance],
        rot: [0, dx ? Math.PI / 2 : 0, 0], uvScale: WOOD_UV_SCALE
      });
    }
    if (ownsEdge) {
      batch.add(wallMat, new THREE.BoxGeometry(0.055, 0.18, 0.40), {
        pos: [dx * 0.5 + dz * 0.26, 0.09, dz * 0.5 - dx * 0.26],
        rot: [0, dx ? 0 : Math.PI / 2, 0]
      });
    }
  }

  batch.flushInto(group);

  // Wind-animated striped fabric awning
  const awning = new THREE.Group();
  awning.userData.isWindCrown = true;
  awning.userData.windPhase = rng() * Math.PI * 2;
  const sail = makeClothMesh(new THREE.PlaneGeometry(0.38, 0.26, 2, 2), clothMat);
  sail.rotation.x = -Math.PI * 0.38;
  awning.position.set(0.06, 0.44, d * 0.56);
  awning.add(sail);
  group.add(awning);

  group.userData.nightLightOffset = new THREE.Vector3(0, 0.45, 0.45);
  group.userData.nightLightColor = 0xffa447;
  group.userData.nightLightPriority = 1;

  return group;
}

/**
 * Kanalbrücke (1x1, water, isWalkable: true):
 * Sandstone block arch bridge with weathered wooden plank deck & side rails.
 */
export function buildCanalBridgeMesh(_seed: number, _level = 1): THREE.Group {
  const m = getSharedBuildingMaterials();
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();

  for (const sz of [-0.46, 0.46]) {
    batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.66, 0.56, 0.22), {
      pos: [0, 0.04, sz]
    });
  }

  const segs = 7;
  const span = 1.18;
  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1);
    const z = (t - 0.5) * span;
    const archY = 0.22 + Math.sin(t * Math.PI) * 0.19;
    const pitch = -Math.cos(t * Math.PI) * 0.32;

    batch.add(m.matSandstone, new THREE.BoxGeometry(0.64, 0.08, span / segs + 0.03), {
      pos: [0, archY - 0.03, z],
      rot: [pitch, 0, 0]
    });
    batch.add(m.matWoodPlanks, new THREE.BoxGeometry(0.54, 0.03, span / segs + 0.02), {
      pos: [0, archY + 0.02, z],
      rot: [pitch, 0, 0],
      uvScale: WOOD_UV_SCALE
    });

    for (const sx of [-0.28, 0.28]) {
      batch.add(m.matWoodDark, new THREE.BoxGeometry(0.045, 0.14, span / segs + 0.02), {
        pos: [sx, archY + 0.09, z],
        rot: [pitch, 0, 0],
        uvScale: WOOD_UV_SCALE
      });
    }
  }

  for (const sx of [-0.28, 0.28]) {
    for (const sz of [-0.52, 0.52]) {
      batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.1, 0.24, 0.1), {
        pos: [sx, 0.31, sz]
      });
    }
  }

  batch.flushInto(group);
  return group;
}

/**
 * Nil-Anlegestelle (1x2, shore, autoOrientToWater: true):
 * Sandstone stepped quay + weathered woodPlanks pier jutting over water + striped canopy.
 */
export function buildNileDockMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const m = getSharedBuildingMaterials();
  const clothChoices = [m.matStripedCloth, m.matTerracottaCloth, m.matOchreCloth];
  const clothMat = clothChoices[Math.floor(rng() * clothChoices.length)];

  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();

  // Stepped sandstone embankment & stairs descending to pier (-X)
  batch.add(m.matSandstone, new THREE.BoxGeometry(0.86, 0.14, 1.82), {
    pos: [0.03, 0.06, 0]
  });
  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.24, 0.1, 0.78), {
    pos: [-0.42, 0.01, -0.15]
  });
  batch.add(m.matSandstone, new THREE.BoxGeometry(0.2, 0.08, 0.74), {
    pos: [-0.54, -0.04, -0.15]
  });

  const mask = adjacency?.localSameTypeMask ?? 0;
  const connected = mask !== 0;
  const pierY = -0.05;
  const north = mask & N ? -1 : -0.53;
  const south = mask & S ? 1 : 0.23;
  for (let i = 0; i < 9; i++) {
    batch.add(m.matWoodPlanks, new THREE.BoxGeometry(0.098, 0.045, south - north), {
      pos: [-0.44 - i * 0.115, pierY, (north + south) / 2], uvScale: WOOD_UV_SCALE
    });
  }

  for (const [side, z] of [[N, north + 0.04], [S, south - 0.04]]) {
    if (mask & side) continue;
    batch.add(m.matWoodDark, new THREE.BoxGeometry(1.12, 0.05, 0.06), {
      pos: [-0.9, pierY - 0.04, z], uvScale: WOOD_UV_SCALE
    });
    for (const x of [-0.56, -0.96, -1.34]) {
      batch.add(m.matWoodDark, new THREE.CylinderGeometry(0.042, 0.046, 0.82, 6), {
        pos: [x, pierY - 0.22, z], uvScale: WOOD_UV_SCALE
      });
    }
  }

  if (connected) {
    // Split the landward deck into unit lengths to meet even a half-covered long edge.
    for (const z of [-0.5, 0.5]) {
      const joins = (side: number) => adjacency!.contacts.some(c => c.side === side && c.z === z);
      const left = joins(W) ? -0.5 : -0.45;
      const right = joins(E) ? 0.5 : 0.46;
      const lo = z < 0 && !(mask & N) ? -0.94 : z - 0.5;
      const hi = z > 0 && !(mask & S) ? 0.94 : z + 0.5;
      batch.add(m.matWoodPlanks, new THREE.BoxGeometry(right - left, 0.055, hi - lo), {
        pos: [(left + right) / 2, 0.15, (lo + hi) / 2], uvScale: WOOD_UV_SCALE
      });
    }
    const mast: Point3 = [-0.13, 0.95, -0.40];
    const tip: Point3 = [-0.84, 0.87, -0.40];
    addBeam(batch, m.matWoodDark, [-0.13, 0.16, -0.40], mast, 0.075);
    addBeam(batch, m.matWoodPlanks, mast, tip, 0.065);
    addBeam(batch, m.matWoodPlanks, [-0.13, 0.46, -0.40], [-0.61, 0.88, -0.40], 0.045);
    addBeam(batch, m.matWoodDark, tip, [-0.84, 0.46, -0.40], 0.015);
    batch.add(m.matOchreCloth, new THREE.BoxGeometry(0.17, 0.12, 0.15), { pos: [-0.84, 0.40, -0.40] });
    for (const [x, y] of [[0.08, 0.25], [0.26, 0.25], [0.17, 0.39]]) {
      batch.addRepeated(m.matOchreCloth, new THREE.BoxGeometry(0.17, 0.14, 0.19), { pos: [x, y, -0.68] });
      batch.addRepeated(m.matWoodDark, new THREE.BoxGeometry(0.026, 0.15, 0.20), { pos: [x, y, -0.68] });
    }
    for (const [side, z] of [[N, -0.83], [S, 0.83]]) {
      if (mask & side) continue;
      batch.addRepeated(m.matSandstone, new THREE.BoxGeometry(0.18, 0.30, 0.18), { pos: [-0.33, 0.32, z] });
      batch.addRepeated(m.matSandstoneDark, new THREE.CylinderGeometry(0.135, 0.065, 0.09, 8), { pos: [-0.33, 0.51, z] });
      batch.addRepeated(m.matBrazierFire, new THREE.ConeGeometry(0.09, 0.16, 6), { pos: [-0.33, 0.61, z] });
      group.userData.nightLightOffset = new THREE.Vector3(-0.33, 0.64, z);
      group.userData.nightLightPriority = 3;
    }
  }

  // Canopy poles & harbor lantern
  for (const px of [-0.22, 0.28]) {
    for (const pz of [0.22, 0.76]) {
      batch.add(m.matWoodDark, new THREE.CylinderGeometry(0.02, 0.022, 0.56, 5), {
        pos: [px, 0.36, pz],
        uvScale: WOOD_UV_SCALE
      });
    }
  }

  if (!(mask & S)) {
    batch.addRepeated(m.matWoodDark, new THREE.CylinderGeometry(0.018, 0.022, 0.42, 5), {
      pos: [-1.34, pierY + 0.21, 0.18],
      uvScale: WOOD_UV_SCALE
    });
    batch.addRepeated(sharedWindowMaterial, new THREE.OctahedronGeometry(0.055, 0), {
      pos: [-1.34, pierY + 0.44, 0.18]
    });
  }

  batch.flushInto(group);

  const canopy = new THREE.Group();
  canopy.userData.isWindCrown = true;
  canopy.userData.windPhase = rng() * Math.PI * 2;
  canopy.position.set(0.03, 0.64, 0.49);
  const roofCloth = makeClothMesh(new THREE.BoxGeometry(0.58, 0.04, 0.62), clothMat);
  roofCloth.rotation.z = 0.08;
  canopy.add(roofCloth);
  group.add(canopy);

  group.userData.nightLightOffset ??= new THREE.Vector3(-1.1, 0.45, 0.1);
  group.userData.nightLightColor = 0xffaa44;
  group.userData.nightLightPriority ??= 1;

  return group;
}

/**
 * Obelisk (1x1, land):
 * Carved sandstoneBlock stepped pedestal + monolithic sandstone shaft & natural stone pyramidion.
 */
export function buildObeliskMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const m = getSharedBuildingMaterials();
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();

  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.72, 0.1, 0.72), {
    pos: [0, 0.05, 0]
  });
  batch.add(m.matSandstone, new THREE.BoxGeometry(0.52, 0.13, 0.52), {
    pos: [0, 0.165, 0]
  });

  const shaftH = 1.62 + rng() * 0.2;
  batch.add(m.matSandstone, new THREE.CylinderGeometry(0.095, 0.175, shaftH, 4), {
    pos: [0, 0.23 + shaftH * 0.5, 0],
    rot: [0, Math.PI * 0.25, 0]
  });

  const tipH = 0.23;
  batch.add(m.matLimestoneCap, new THREE.ConeGeometry(0.096, tipH, 4), {
    pos: [0, 0.23 + shaftH + tipH * 0.5, 0],
    rot: [0, Math.PI * 0.25, 0]
  });

  addMonumentApron(group, 1, adjacency);
  batch.flushInto(group);
  return group;
}

/**
 * Pyramide (3x3, land, maxLevel: 3) – Authentic Ancient Egyptian materials, ZERO bright yellow gold!
 * Level 1: 6-step sandy-brown Step Pyramid (sandstoneBlock) with wooden ramp scaffolding
 * Level 2: Larger Limestone Pyramid over stepped sandstone courses
 * Level 3: Full majestic smooth Tura Limestone Pyramid (turaLimestone) up to a subtle stone capstone
 */
export function buildPyramidMesh(_seed: number, level = 1): THREE.Group {
  const m = getSharedBuildingMaterials();
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const clampedLevel = Math.max(1, Math.min(3, level));

  // Low weathered sandstone plinth blending cleanly into the sand
  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(2.84, 0.08, 2.84), {
    pos: [0, 0.04, 0]
  });

  if (clampedLevel === 1) {
    // Level 1: 6-tier sandy-brown Step Pyramid (Stufenpyramide)
    const tiers = 6;
    let curY = 0.08;
    for (let i = 0; i < tiers; i++) {
      const size = 2.52 - i * 0.37;
      const th = 0.27 - i * 0.012;
      const tierMat = i % 2 === 0 ? m.matSandstone : m.matSandstoneDark;
      batch.add(tierMat, new THREE.BoxGeometry(size, th, size), {
        pos: [0, curY + th * 0.5, 0]
      });
      curY += th;
    }

    // Small sandstone entrance shrine + subtle wooden construction timber frame on +Z flank
    batch.add(m.matSandstone, new THREE.BoxGeometry(0.46, 0.32, 0.26), {
      pos: [0, 0.24, 1.26]
    });
    batch.add(m.matWoodDark, new THREE.BoxGeometry(0.18, 0.22, 0.28), {
      pos: [0, 0.19, 1.27],
      uvScale: WOOD_UV_SCALE
    });
    // Wooden builder sled/scaffolding accent inspired by reference art
    for (const sx of [0.58, 0.88]) {
      batch.add(m.matWoodDark, new THREE.BoxGeometry(0.04, 0.52, 0.04), {
        pos: [sx, 0.34, 1.18],
        rot: [-0.28, 0, 0],
        uvScale: WOOD_UV_SCALE
      });
    }
    batch.add(m.matWoodPlanks, new THREE.BoxGeometry(0.36, 0.04, 0.18), {
      pos: [0.73, 0.44, 1.14],
      uvScale: WOOD_UV_SCALE
    });
  } else if (clampedLevel === 2) {
    // Level 2: Stepped sandstone lower courses + smooth pale Tura limestone upper pyramid
    batch.add(m.matSandstone, new THREE.BoxGeometry(2.62, 0.22, 2.62), {
      pos: [0, 0.19, 0]
    });
    batch.add(m.matSandstoneDark, new THREE.BoxGeometry(2.38, 0.2, 2.38), {
      pos: [0, 0.4, 0]
    });

    const pyrH = 1.62;
    const radius = 2.22 * Math.SQRT1_2;
    batch.add(m.matTuraLimestone, new THREE.ConeGeometry(radius, pyrH, 4), {
      pos: [0, 0.5 + pyrH * 0.5, 0],
      rot: [0, Math.PI * 0.25, 0]
    });

    batch.add(m.matSandstone, new THREE.BoxGeometry(0.62, 0.42, 0.3), {
      pos: [0, 0.29, 1.28]
    });
    batch.add(m.matWoodDark, new THREE.BoxGeometry(0.22, 0.28, 0.32), {
      pos: [0, 0.22, 1.29],
      uvScale: WOOD_UV_SCALE
    });
  } else {
    // Level 3: Authentic full Tura Limestone Great Pyramid up to a subtle natural stone capstone!
    batch.add(m.matSandstone, new THREE.BoxGeometry(2.72, 0.14, 2.72), {
      pos: [0, 0.15, 0]
    });

    const bodyH = 2.08;
    const rBottom = 2.64 * Math.SQRT1_2;
    const rTop = 0.22 * Math.SQRT1_2;
    batch.add(m.matTuraLimestone, new THREE.CylinderGeometry(rTop, rBottom, bodyH, 4), {
      pos: [0, 0.22 + bodyH * 0.5, 0],
      rot: [0, Math.PI * 0.25, 0]
    });

    // Tiny unpretentious weathered limestone capstone (zero bright yellow gold, zero bloom!)
    const capH = 0.19;
    batch.add(m.matLimestoneCap, new THREE.ConeGeometry(rTop * 1.01, capH, 4), {
      pos: [0, 0.22 + bodyH + capH * 0.5, 0],
      rot: [0, Math.PI * 0.25, 0]
    });

    // Carved limestone mortuary entrance portal on +Z
    batch.add(m.matTuraLimestone, new THREE.BoxGeometry(0.68, 0.46, 0.28), {
      pos: [0, 0.31, 1.28]
    });
    batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.52, 0.08, 0.32), {
      pos: [0, 0.52, 1.28]
    });
    batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.2, 0.28, 0.3), {
      pos: [0, 0.22, 1.29]
    });

    // Two subtle sandstone fire bowls flanking the entrance for warm night atmosphere
    for (const sx of [-0.44, 0.44]) {
      batch.add(m.matSandstoneDark, new THREE.CylinderGeometry(0.08, 0.05, 0.16, 6), {
        pos: [sx, 0.16, 1.35]
      });

      const ember = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 5), m.matBrazierFire);
      ember.position.set(sx, 0.27, 1.35);
      ember.castShadow = true;
      ember.userData.isFireEmber = true;
      ember.userData.firePhase = sx * 3.1;
      group.add(ember);
    }

    group.userData.nightLightOffset = new THREE.Vector3(0, 0.52, 1.34);
    group.userData.nightLightColor = 0xff8833;
    group.userData.nightLightPriority = 3;
  }

  // Exposed, broken sandstone courses carry the monument down into the sand.
  for (let side = 0; side < 4; side++) {
    for (let i = -1; i <= 1; i++) {
      const along = i * 0.83;
      const out = 1.36 + 0.025 * Math.sin(side + i);
      const x = side < 2 ? along : (side === 2 ? out : -out);
      const z = side >= 2 ? along : (side === 0 ? out : -out);
      batch.add(m.matSandstoneDark, new THREE.CylinderGeometry(0.46, 0.49, 0.18, 6), {
        pos: [x, 0.045, z], scale: side < 2 ? [1.12, 1, 0.36] : [0.36, 1, 1.12]
      });
    }
  }
  batch.flushInto(group);
  return group;
}

/**
 * Marktplatz (2x1, land, spawnsResidents: 1):
 * Sandstone plaza with stripedFabric bazaar tents, wooden tables & glowing market lantern.
 */
export function buildMarketplaceMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const m = getSharedBuildingMaterials();
  const cloths = [m.matStripedCloth, m.matTerracottaCloth, m.matOchreCloth, m.matTealCloth];
  const idxA = Math.floor(rng() * cloths.length);
  const tentMatA = cloths[idxA];
  const tentMatB = cloths[(idxA + 1) % cloths.length];

  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();

  batch.add(m.matSandstone, new THREE.BoxGeometry(1.88, 0.07, 0.88), {
    pos: [0, 0.035, 0]
  });
  batch.add(m.matTerracottaCloth, new THREE.BoxGeometry(0.68, 0.018, 0.48), {
    pos: [0.02, 0.078, 0.1],
    rot: [0, (rng() - 0.5) * 0.15, 0],
    uvScale: CLOTH_UV_SCALE
  });

  const addStallStatic = (cx: number, cz: number) => {
    for (const px of [-0.28, 0.28]) {
      for (const pz of [-0.22, 0.22]) {
        batch.add(m.matWoodDark, new THREE.CylinderGeometry(0.018, 0.02, 0.56, 5), {
          pos: [cx + px, 0.35, cz + pz],
          uvScale: WOOD_UV_SCALE
        });
      }
    }
    batch.add(m.matWoodPlanks, new THREE.BoxGeometry(0.46, 0.18, 0.22), {
      pos: [cx, 0.16, cz + 0.06],
      uvScale: WOOD_UV_SCALE
    });
  };

  addStallStatic(-0.5, -0.05);
  addStallStatic(0.5, -0.06);

  // Market lantern post
  batch.addRepeated(m.matWoodDark, new THREE.CylinderGeometry(0.018, 0.022, 0.66, 5), {
    pos: [0, 0.38, -0.26],
    uvScale: WOOD_UV_SCALE
  });
  batch.addRepeated(sharedWindowMaterial, new THREE.OctahedronGeometry(0.062, 0), {
    pos: [0, 0.68, -0.2]
  });

  for (const edge of adjacency?.contacts ?? []) {
    if (!edge.ownsEdge) continue;
    const { dx, dz } = edgeDirection(edge.side);
    const yaw = dx ? Math.PI / 2 : 0;
    const x = edge.x, z = edge.z;
    // One rug and sagging striped sail per occupied unit of shared boundary.
    batch.add(tentMatB, new THREE.BoxGeometry(0.50, 0.016, 0.48), {
      pos: [x, 0.089, z], rot: [0, yaw, 0], uvScale: CLOTH_UV_SCALE
    });
    const sail = new THREE.PlaneGeometry(0.50, 0.70, 1, 4);
    sail.rotateX(-Math.PI / 2);
    const vertices = sail.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      const along = vertices.getZ(i) / 0.35;
      vertices.setY(i, 0.075 * along * along);
    }
    batch.add(tentMatA, sail, { pos: [x, 0.61, z], rot: [0, yaw, 0], uvScale: CLOTH_UV_SCALE });
    for (const along of [-0.34, 0.34]) {
      for (const across of [-0.24, 0.24]) {
        const px = x + dx * along + dz * across, pz = z + dz * along - dx * across;
        addBeam(batch, m.matWoodDark, [px, 0.08, pz], [px, 0.69, pz], 0.024);
      }
    }
    batch.add(m.matWoodPlanks, new THREE.BoxGeometry(0.17, 0.13, 0.45), {
      pos: [x + 0.17 * dz, 0.16, z - 0.17 * dx], rot: [0, yaw, 0]
    });
  }

  const courtyard = adjacency?.cluster2x2;
  if (courtyard?.isAnchor) {
    const x = courtyard.centerX, z = courtyard.centerZ;
    batch.add(m.matSandstone, new THREE.CylinderGeometry(0.43, 0.46, 0.07, 8), { pos: [x, 0.092, z] });
    for (const ox of [-0.27, 0.27]) {
      for (const oz of [-0.27, 0.27]) {
        addBeam(batch, m.matWoodDark, [x + ox, 0.12, z + oz], [x + ox, 0.96, z + oz], 0.035);
      }
    }
    batch.add(tentMatB, new THREE.ConeGeometry(0.54, 0.31, 4), {
      pos: [x, 1.08, z], rot: [0, Math.PI / 4, 0], uvScale: CLOTH_UV_SCALE
    });
    for (const side of [-1, 1]) {
      const lineZ = z + side * 0.27;
      addBeam(batch, m.matWoodDark, [x - 0.27, 0.85, lineZ], [x + 0.27, 0.85, lineZ], 0.014);
      for (let i = -1; i <= 1; i++) {
        const pennant = new THREE.BufferGeometry();
        pennant.setAttribute('position', new THREE.Float32BufferAttribute([
          -0.07, 0, 0, 0.07, 0, 0, 0.012, -0.12, 0.02
        ], 3));
        batch.add(cloths[(idxA + i + 2) % cloths.length], pennant, {
          pos: [x + i * 0.17, 0.85, lineZ], uvScale: CLOTH_UV_SCALE
        });
      }
    }
  }

  batch.flushInto(group);

  // Wind-swaying bazaar tent canopies
  const addStallCanopy = (cx: number, cz: number, mat: THREE.Material, tilt: number) => {
    const canopyGrp = new THREE.Group();
    canopyGrp.userData.isWindCrown = true;
    canopyGrp.userData.windPhase = rng() * Math.PI * 2;
    canopyGrp.position.set(cx, 0.63, cz);
    const roof = makeClothMesh(new THREE.ConeGeometry(0.46, 0.21, 4), mat);
    roof.rotation.y = Math.PI * 0.25;
    roof.scale.set(1.05, 1, 0.85);
    roof.rotation.z = tilt;
    canopyGrp.add(roof);
    group.add(canopyGrp);
  };

  addStallCanopy(-0.5, -0.05, tentMatA, 0.04);
  addStallCanopy(0.5, -0.06, tentMatB, -0.04);

  group.userData.nightLightOffset = new THREE.Vector3(0, 0.65, 0);
  group.userData.nightLightColor = 0xffa84c;
  group.userData.nightLightPriority = 2;

  return group;
}

/**
 * Säulentempel (2x2, land):
 * Sandstone block pylons, colonnade of carved papyrus columns, draped overhead terracotta & ochre
 * shade sails (matching reference art!), inner sanctuary & two flickering fire braziers.
 */
export function buildColumnTempleMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const m = getSharedBuildingMaterials();
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();

  // Stepped sandstone stylobate
  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(1.92, 0.1, 1.92), {
    pos: [0, 0.05, 0]
  });
  batch.add(m.matSandstone, new THREE.BoxGeometry(1.78, 0.1, 1.78), {
    pos: [0, 0.15, 0]
  });

  const deckY = 0.2;

  // Twin battered Sandstone Entrance Pylons (+Z) & Rear Pylons (-Z) framing open colonnade court
  for (const sx of [-0.54, 0.54]) {
    batch.add(m.matSandstone, new THREE.CylinderGeometry(0.26, 0.34, 0.96, 4), {
      pos: [sx, deckY + 0.48, 0.64],
      rot: [0, Math.PI * 0.25, 0],
      scale: [1.15, 1, 0.68]
    });
    batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.46, 0.06, 0.3), {
      pos: [sx, deckY + 0.98, 0.64]
    });
  }

  // Central entrance portal lintel
  batch.add(m.matTuraLimestone, new THREE.BoxGeometry(0.56, 0.14, 0.26), {
    pos: [0, deckY + 0.66, 0.64]
  });

  // Double row of carved Papyrus Columns + longitudinal sandstone architrave beams
  const colPositions: Array<[number, number]> = [
    [-0.5, 0.18],
    [0.5, 0.18],
    [-0.5, -0.22],
    [0.5, -0.22],
    [-0.5, -0.62],
    [0.5, -0.62]
  ];

  for (const [cx, cz] of colPositions) {
    batch.add(m.matSandstoneDark, new THREE.CylinderGeometry(0.11, 0.12, 0.06, 8), {
      pos: [cx, deckY + 0.03, cz]
    });
    batch.add(m.matSandstone, new THREE.CylinderGeometry(0.085, 0.1, 0.64, 8), {
      pos: [cx, deckY + 0.38, cz]
    });
    // Painted terracotta/teal papyrus capital
    batch.add(m.matSandstoneDark, new THREE.CylinderGeometry(0.135, 0.08, 0.13, 8), {
      pos: [cx, deckY + 0.74, cz]
    });
  }

  // Architrave beams along left, right & cross-tie
  for (const sx of [-0.5, 0.5]) {
    batch.add(m.matSandstone, new THREE.BoxGeometry(0.2, 0.09, 1.24), {
      pos: [sx, deckY + 0.85, -0.02]
    });
  }
  batch.add(m.matSandstone, new THREE.BoxGeometry(1.18, 0.08, 0.16), {
    pos: [0, deckY + 0.86, -0.62]
  });

  // Inner Sanctuary Shrine at rear (-Z)
  batch.add(m.matSandstone, new THREE.BoxGeometry(0.76, 0.7, 0.42), {
    pos: [0, deckY + 0.35, -0.64]
  });
  batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.22, 0.36, 0.06), {
    pos: [0, deckY + 0.22, -0.42]
  });

  // Fire brazier stone stands
  for (const sx of [-0.3, 0.3]) {
    batch.add(m.matSandstoneDark, new THREE.CylinderGeometry(0.05, 0.09, 0.18, 6), {
      pos: [sx, deckY + 0.09, 0.86]
    });
    batch.add(m.matWoodDark, new THREE.CylinderGeometry(0.11, 0.05, 0.09, 7), {
      pos: [sx, deckY + 0.21, 0.86]
    });
  }

  addMonumentApron(group, 2, adjacency);
  batch.flushInto(group);

  // Draped overhead temple courtyard shade awnings (terracotta & ochre, inspired by reference art!)
  const sailConfigs: Array<[number, THREE.Material]> = [
    [0.2, m.matTerracottaCloth],
    [-0.22, m.matOchreCloth]
  ];
  for (const [sz, sMat] of sailConfigs) {
    const shadeGrp = new THREE.Group();
    shadeGrp.userData.isWindCrown = true;
    shadeGrp.userData.windPhase = rng() * Math.PI * 2 + sz * 3;
    shadeGrp.position.set(0, deckY + 0.83, sz);

    // Gently sagging catenary awning plane
    const plane = new THREE.PlaneGeometry(0.88, 0.34, 4, 2);
    plane.rotateX(-Math.PI * 0.5);
    const pAttr = plane.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pAttr.count; i++) {
      const px = pAttr.getX(i);
      const sag = (1.0 - (px / 0.44) * (px / 0.44)) * 0.065;
      pAttr.setY(i, -sag);
    }
    const sailMesh = makeClothMesh(plane, sMat);
    shadeGrp.add(sailMesh);
    group.add(shadeGrp);
  }

  // Two flickering fire flames
  for (const sx of [-0.3, 0.3]) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.18, 5), m.matBrazierFire);
    flame.position.set(sx, deckY + 0.32, 0.86);
    flame.castShadow = true;
    flame.userData.isFireEmber = true;
    flame.userData.firePhase = sx * 5.3 + rng() * 2.0;
    group.add(flame);
  }

  group.userData.nightLightOffset = new THREE.Vector3(0, 0.68, 0.86);
  group.userData.nightLightColor = 0xff822e;
  group.userData.nightLightPriority = 3;

  return group;
}

let farmMatsReady = false;
let matFarmBed!: THREE.MeshStandardMaterial;
let matCropGreen!: THREE.MeshStandardMaterial;
let matCropWheat!: THREE.MeshStandardMaterial;
let matCanalRill!: THREE.MeshStandardMaterial;

function getFarmMaterials() {
  if (!farmMatsReady) {
    const texFarm = getPixelTexture('farmRows');
    matFarmBed = new THREE.MeshStandardMaterial({
      map: texFarm,
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.01,
      flatShading: true
    });
    matCropGreen = new THREE.MeshStandardMaterial({
      map: getPixelTexture('turaLimestone'),
      color: 0x5c8438,
      roughness: 0.88,
      flatShading: true
    });
    matCropWheat = new THREE.MeshStandardMaterial({
      map: getPixelTexture('turaLimestone'),
      color: 0xd8ad4b,
      roughness: 0.86,
      flatShading: true
    });
    matCanalRill = new THREE.MeshStandardMaterial({
      map: getPixelTexture('turaLimestone'),
      color: 0x3b7884,
      roughness: 0.35,
      metalness: 0.08,
      flatShading: true
    });
    farmMatsReady = true;
  }
  return { matFarmBed, matCropGreen, matCropWheat, matCanalRill };
}

/**
 * Sphinx (2x1, land, monument, isWalkable: false):
 * Stepped sandstone plinth, recumbent lion body with folded haunches & tail, parallel outstretched
 * forepaws with Dream Stele between them, and Pharaoh head with flared trapezoidal Nemes headdress.
 * Static sandstone parts are merged via StaticGeometryBatcher (mergeGeometries).
 */
export function buildSphinxMesh(_seed: number, _level = 1): THREE.Group {
  const m = getSharedBuildingMaterials();
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();

  // 1. Stepped sandstone pedestal (2x1 footprint: X in [-0.94, +0.94], Z in [-0.44, +0.44])
  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(1.88, 0.08, 0.88), {
    pos: [0, 0.04, 0]
  });
  batch.add(m.matSandstone, new THREE.BoxGeometry(1.74, 0.08, 0.76), {
    pos: [0, 0.12, 0]
  });

  const baseY = 0.16;

  // 2. Recumbent lion torso, elevated chest, rounded hind haunches & curled tail
  batch.add(m.matSandstone, new THREE.BoxGeometry(0.92, 0.34, 0.42), {
    pos: [-0.24, baseY + 0.17, 0]
  });
  // Spine bevel
  batch.add(m.matSandstone, new THREE.BoxGeometry(0.84, 0.08, 0.32), {
    pos: [-0.24, baseY + 0.36, 0]
  });
  // Elevated proud lion chest
  batch.add(m.matSandstone, new THREE.CylinderGeometry(0.24, 0.3, 0.44, 4), {
    pos: [0.18, baseY + 0.22, 0],
    rot: [0, Math.PI * 0.25, 0],
    scale: [0.95, 1, 1.08]
  });

  // Folded hind legs & rear paws on both flanks
  for (const sz of [-0.23, 0.23]) {
    batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.42, 0.26, 0.14), {
      pos: [-0.52, baseY + 0.13, sz]
    });
    batch.add(m.matSandstone, new THREE.BoxGeometry(0.24, 0.13, 0.14), {
      pos: [-0.28, baseY + 0.065, sz * 1.04]
    });
  }

  // Rump & curled lion tail along right flank (+Z)
  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.14, 0.24, 0.36), {
    pos: [-0.72, baseY + 0.12, 0]
  });
  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.36, 0.08, 0.07), {
    pos: [-0.56, baseY + 0.1, 0.27],
    rot: [0, 0.12, 0.15]
  });

  // 3. Two parallel outstretched forepaws + articulated toes + Dream Stele between paws
  for (const sz of [-0.18, 0.18]) {
    batch.add(m.matSandstone, new THREE.BoxGeometry(0.52, 0.14, 0.14), {
      pos: [0.54, baseY + 0.07, sz]
    });
    // Paw toes block
    batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.1, 0.11, 0.15), {
      pos: [0.81, baseY + 0.055, sz]
    });
  }

  // Carved Dream Stele (Opferstele) between the outstretched paws
  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.06, 0.23, 0.14), {
    pos: [0.52, baseY + 0.115, 0]
  });
  batch.add(m.matTuraLimestone, new THREE.BoxGeometry(0.04, 0.05, 0.12), {
    pos: [0.53, baseY + 0.24, 0]
  });

  // 4. Pharaoh Head & Characteristic Trapezoidal Nemes Headdress
  // Flared Nemes headcloth hood (trapezoidal silhouette)
  batch.add(m.matSandstoneDark, new THREE.CylinderGeometry(0.17, 0.29, 0.32, 4), {
    pos: [0.2, baseY + 0.61, 0],
    rot: [0, Math.PI * 0.25, 0],
    scale: [0.82, 1, 1.32]
  });
  // Top crown cap of Nemes
  batch.add(m.matSandstone, new THREE.BoxGeometry(0.22, 0.06, 0.28), {
    pos: [0.2, baseY + 0.78, 0]
  });
  // Two Nemes lappet flaps resting down onto the chest
  for (const sz of [-0.15, 0.15]) {
    batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.1, 0.22, 0.09), {
      pos: [0.31, baseY + 0.42, sz],
      rot: [0, 0, -0.18]
    });
  }

  // Clean geometric Pharaoh face (+X) + nose bridge + Uraeus cobra crest + royal beard
  batch.add(m.matSandstone, new THREE.BoxGeometry(0.2, 0.23, 0.21), {
    pos: [0.28, baseY + 0.6, 0]
  });
  // Brow & nose bridge readable in pixel-art
  batch.add(m.matSandstone, new THREE.BoxGeometry(0.06, 0.04, 0.19), {
    pos: [0.38, baseY + 0.67, 0]
  });
  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.06, 0.1, 0.045), {
    pos: [0.39, baseY + 0.61, 0]
  });
  // Royal Uraeus crest on forehead
  batch.add(m.matTuraLimestone, new THREE.BoxGeometry(0.05, 0.07, 0.045), {
    pos: [0.38, baseY + 0.74, 0]
  });
  // Ceremonial plaited chin beard
  batch.add(m.matSandstoneDark, new THREE.BoxGeometry(0.06, 0.14, 0.06), {
    pos: [0.35, baseY + 0.44, 0],
    rot: [0, 0, -0.15]
  });

  batch.flushInto(group);
  return group;
}

/**
 * Oasen-Acker (1x1, land, nature):
 * Pixelated grain & vegetable furrows (farmRows), wooden plank border & narrow irrigation rill.
 */
export function buildOasisFarmMesh(seed: number, _level = 1, adjacency?: AdjacencyContext): THREE.Group {
  const rng = createRng(seed);
  const m = getSharedBuildingMaterials();
  const fm = getFarmMaterials();
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();

  // Joined fields share a world-space furrow direction, including rotated plots.
  const mask = adjacency?.sameTypeMask ?? 0;
  const west = mask & W ? -0.5 : -0.47;
  const east = mask & E ? 0.5 : 0.47;
  const north = mask & N ? -0.5 : -0.47;
  const south = mask & S ? 0.5 : 0.47;
  batch.add(fm.matFarmBed, new THREE.BoxGeometry(east - west, 0.05, south - north), {
    pos: [(east + west) / 2, 0.025, (north + south) / 2], uvScale: 1
  });
  const channelX = -0.39;
  batch.add(fm.matCanalRill, new THREE.BoxGeometry(0.09, 0.012, south - north), {
    pos: [channelX, 0.053, (south + north) / 2]
  });
  if (mask & (E | W)) {
    const left = mask & W ? west : channelX;
    const right = mask & E ? east : channelX;
    batch.add(fm.matCanalRill, new THREE.BoxGeometry(right - left, 0.012, 0.06), {
      pos: [(left + right) / 2, 0.054, -0.40]
    });
  }

  for (const [side, z] of [[N, north], [S, south]]) {
    if (!(mask & side)) batch.add(m.matWoodDark, new THREE.BoxGeometry(east - west, 0.075, 0.04), {
      pos: [(east + west) / 2, 0.042, z], uvScale: WOOD_UV_SCALE
    });
  }
  for (const [side, x] of [[W, west], [E, east]]) {
    if (!(mask & side)) batch.add(m.matWoodDark, new THREE.BoxGeometry(0.04, 0.075, south - north), {
      pos: [x, 0.042, (south + north) / 2], uvScale: WOOD_UV_SCALE
    });
  }

  // Deterministic crop rows: golden emmer wheat sheaves & round leafy green cabbages
  const isMostlyWheat = rng() > 0.48;
  for (let row = 0; row < 3; row++) {
    const rz = -0.28 + row * 0.28;
    const rowWheat = isMostlyWheat ? row !== 2 : row === 0;

    for (let col = 0; col < 3; col++) {
      const cx = -0.2 + col * 0.25 + (rng() - 0.5) * 0.04;
      if (rowWheat) {
        const wh = 0.16 + rng() * 0.08;
        batch.add(fm.matCropWheat, new THREE.CylinderGeometry(0.065, 0.045, wh, 5), {
          pos: [cx, 0.05 + wh * 0.5, rz],
          rot: [(rng() - 0.5) * 0.12, rng() * Math.PI, (rng() - 0.5) * 0.12]
        });
      } else {
        const rCab = 0.075 + rng() * 0.02;
        batch.add(fm.matCropGreen, new THREE.DodecahedronGeometry(rCab, 0), {
          pos: [cx, 0.05 + rCab * 0.65, rz],
          scale: [1.15, 0.78, 1.15],
          rot: [0, rng() * Math.PI, 0]
        });
      }
    }
  }

  batch.flushInto(group);
  if (mask && adjacency) {
    for (const mesh of group.children) mesh.rotation.y = adjacency.rotation * Math.PI / 2;
  }
  return group;
}

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { PrismaRenderPass } from './shaders/prismaTrails';
import { DreamBloomPass } from './shaders/dreamBloomPass';
import { Prisma, type PrismaAction, type PrismaState } from './Prisma';
import { bindPrismaMotion, preparePrismaBuilding } from './shaders/prismaArchitecture';
import { filmGlowFx } from './shaders/filmGlow';
import { WaterReflection, type ReflectionQuality } from './WaterReflection';
import { WaterLightField } from './WaterLightField';
import { waterLightFx } from './shaders/waterLight';
import { IndirectLightField } from './IndirectLightField';
import { indirectFx } from './shaders/indirectLight';
import { shimmerFx } from './shaders/materialShimmer';
import { POOL_WATER_Y } from './builders/poolBuilders';
import { moonPalette } from './builders/moonHouse';
import { meshBuilder, setSurrealRedesign, surrealMode } from './redesigns';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { WebGLRenderer, WebGLRenderTarget } from 'three';

import {
  HALF_GRID,
  cellIndex,
  type BrushTool,
  isBrushTool,
  isParkGateType,
  PlacedBuilding,
  ToolId,
  WorldStateManager,
  gridToWorldCenter,
  isInsideGrid,
  storeyType,
  shopVariantAt,
  topShopFloor,
  MAX_TERRACE_LEVEL,
  TERRACE_STEP,
  terraceTopY
} from '../state/worldState';
import { isNaturalWaterAt, type WorldPresetId } from '../state/worldPresets';
import type { BuildingDefinition } from './buildingRegistry';
import {
  DRY_LAND_HEIGHT,
  VOLCANO,
  buildIslandSkirt,
  buildWaterfallSheets,
  gradeBuildingPads,
  terrainHeightAt,
  updateContactShade,
  TERRAIN_SPAN,
  TERRAIN_RENDER_ORDER,
  buildTerrainMeshes,
  buildTerraceGeometry,
  buildRaisedWaterGeometry,
  buildTerraceFalls,
  baseWaterMask,
  createTerraceFallMaterials,
  fallFxUniforms,
  groundHeightAt,
  waterSurfaceY,
  createMoistureDataTexture,
  updateWaterFlow,
  updateTerrainAndMoisture
} from './builders/terrainBuilder';
import { createDreamTerrainMaterial, DreamTerrainUniforms } from './shaders/dreamTerrainShader';
import { LawnPatterns } from './shaders/lawnBake';
import { createDreamWaterMaterial, createRaisedWaterMaterial, DreamWaterUniforms } from './shaders/dreamWaterShader';
import { createDreamBackdrop, DreamSkyUniforms } from './shaders/dreamSkyShader';
import { createDreamGradePass, DreamGradeUniforms, wavePointerNdc } from './shaders/dreamGradeShader';
import { GroundMistPass } from './shaders/groundMist';
import { DEFAULT_SHOP_VARIANT, SHOP_TYPE, shopVariantLabel, type ShopVariant } from './shopVariants';
import { buildShopModule } from './builders/shopModuleBuilder';
import { getBuildingDefinition, getEffectiveFootprint } from './buildingRegistry';
import { AdjacencyResolver, type AdjacencyContext } from './AdjacencyResolver';
import {
  allOrbMaterials,
  dreamFxUniforms,
  sharedLampMaterial,
  sharedWindowMaterial,
  ORIGINAL_LAMP_GLOW,
  ORIGINAL_ORB_EMISSIVE_INTENSITY,
  ORIGINAL_ORB_GLOW
} from './builders/buildingBuilders';
import { crossedTiles, type BrushPoint } from './gridBrush';
import { isSlideModule, isSlideTrack, slideInlet } from './slideNetwork';
import { COASTER_LOOP, COASTER_TRACK } from './coasterNetwork';
import { RAIL_TRACK, isRailCrossing } from './railNetwork';
import { BuildingBatches } from './BuildingBatches';
import { InstancedPropManager } from './InstancedPropManager';
import { AtmosphereParticles } from './AtmosphereParticles';
import { AmbientMotion } from './AmbientMotion';
import { DreamerSystem, type DreamerInfo, type DreamerStats } from './Dreamers';
import { EYE_HEIGHT, WalkCamera } from './WalkCamera';
import { RIDE_PROFILES, RIDE_TEXTS, RideSession, boardingSeat } from './rides/rideProfiles';
import type { RailLine, SeatAnchor } from './seats';
import { moodLook, moodProgress, starRotation } from './dreamMoods';
import { cloudFx } from './shaders/cloudShadow';
import type { ActionSound, ActionSoundDetails, RailSound } from './AudioManager';

/** Ambient occlusion that skips sprites, water and the void backdrop, at half resolution. */
class DreamGTAOPass extends GTAOPass {
  overrideVisibility(): void {
    super.overrideVisibility();
    this.scene.traverse(obj => {
      // aoProxied: a building mesh the occlusion proxy of BuildingBatches draws instead
      if (obj.userData.noAO || obj.userData.aoProxied) obj.visible = false;
      else if (obj.userData.aoOnly) obj.visible = true;
    });
  }

  setSize(width: number, height: number): void {
    super.setSize(Math.max(1, width >> 1), Math.max(1, height >> 1));
  }

  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget,
    deltaTime: number, maskActive: boolean): void {
    // The G-buffer render must not re-render the shadow map.
    const prev = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    try {
      super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    } finally {
      renderer.shadowMap.autoUpdate = prev;
    }
  }
}

interface SpringAnim {
  object: THREE.Object3D;
  elapsed: number;
  duration: number;
  baseScale: number;
  strength: number;
}

interface BurstParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  size: number;
  color: THREE.Color;
}

interface NightLightAnchor {
  worldPos: THREE.Vector3;
  color: number;
  priority: number;
  flicker: boolean;
}

export interface HoverInfo {
  visible: boolean;
  valid: boolean;
  label: string;
  hint: string;
  isUpgrade?: boolean;
}

export type GridMode = 'auto' | 'on' | 'off';

/** Holding still on a building this long picks it up; moving earlier pans the map. */
const HOLD_TO_GRAB_MS = 220;
/** Pixels the pointer may wander during the hold before it counts as panning. */
const HOLD_MOVE_TOLERANCE = 6;
export const DEFAULT_GRAPHICS_OPTIONS = {
  waterLight: true,
  indirectLight: true,
  extendedMist: true,
  materialShimmer: true,
  lightBalance: true,
  dreamLawn: true,
  meadowFlowers: true,
  softMeadow: true,
  shoreGrass: true,
  filmGlow: true,
  antialias: true,
  contactShadows: true,
  vignette: true,
  dreamGrade: true,
  colorDrift: false,
  prismLight: false,
  dreamWaves: false,
  /** Building redesign A/B preview: true = "Surreal-Test", false = "Original". */
  surrealRedesign: true
};
export type GraphicsOption = keyof typeof DEFAULT_GRAPHICS_OPTIONS;

export interface FloatingTooltipData {
  visible: boolean;
  x: number;
  y: number;
  title: string;
  subtitle: string;
  /** Who lives in or uses the building right now; may span two lines. */
  info?: string;
}

export interface RideInfo {
  label: string;
  /** Riding now; otherwise standing close enough to board. */
  riding: boolean;
  /** Riding and low enough to step off. */
  canLeave: boolean;
  /** Ride bar text for the moment, and why stepping off must wait. */
  status: string;
  wait: string;
}

export interface RenderStats {
  fps: number | null;
  calls: number;
  reflectionCalls: number;
  triangles: number;
  bloomActive: boolean;
  dreamers?: DreamerStats;
}

export interface SceneCallbacks {
  onHoverChange?: (info: HoverInfo) => void;
  onFloatingTooltip?: (tooltip: FloatingTooltipData) => void;
  onPerfStats?: (stats: RenderStats) => void;
  onActionSound?: (kind: ActionSound, details?: ActionSoundDetails) => void;
  onVendingProximity?: (level: number, pan: number) => void;
  onRailSound?: (cue: RailSound, level: number, pan: number) => void;
  /** The selected Träumer's info card (null when nobody is selected). */
  onDreamerInfo?: (info: DreamerInfo | null) => void;
  onWalkingChange?: (active: boolean) => void;
  /** Whose eyes the walk camera looks through (null: walking freely or not at all). */
  onEyeInfo?: (info: { name: string; activity: string } | null) => void;
  /** A ride to board nearby, or the ride the player is on (null: neither). */
  onRideInfo?: (info: RideInfo | null) => void;
  /** First or third person in the walk (V). */
  onWalkViewChange?: (thirdPerson: boolean) => void;
  onPrismaChange?: (state: PrismaState | null) => void;
  /** A short note for the player, e.g. why the camera let go of a Träumer. */
  onNotice?: (text: string) => void;
}

const MAX_BURST_PARTICLES = 220;
const MAX_NIGHT_POINT_LIGHTS = 6; // Strict performance rule: max 6 active PointLights!

const ISO_POLAR_ANGLE = Math.acos(1 / Math.sqrt(3)); // ~35.264° isometric elevation
const ISO_CAMERA_DISTANCE = 68;
const ISO_FRUSTUM_HALF_H = 18.0;
const KEYBOARD_PAN_SPEED = 12;
const KEYBOARD_PAN_KEYS = new Set(['w', 'a', 's', 'd']);
const SHADOW_FRUSTUM_HALF = 33.0;
/** On foot the sun shadow covers a smaller window around the player, three times sharper. */
const WALK_SHADOW_HALF = 10.0;
/** The walk window moves in steps of whole texel blocks, so it is redrawn about once a step. */
const WALK_SHADOW_STEP_TEXELS = 128;
/** The light direction follows the moving sun in steps of about a quarter degree. */
const LIGHT_DIR_STEP = 0.0045;
const SHADOW_MAP_RES = 2048;
/**
 * The sun shadow map is not redrawn every frame. Changes to the static scene, the light
 * or the shadow window redraw it at once; movers only refresh it every second frame
 * (but not more often than every 30 ms, and at the latest after 80 ms). One shadow texel
 * is 0.032 units; Träumer walk 0.4 and trains 0.9 units/s, so the shadow trails by about
 * a texel. Swaying crowns and hovering rocks move far slower and refresh every 120 ms.
 */
const SHADOW_MOVER_MIN_INTERVAL = 0.03;
const SHADOW_MOVER_MAX_INTERVAL = 0.08;
const SHADOW_SWAY_INTERVAL = 0.12;

export class SceneManager {
  private nextVendingCheck = 0;
  private container: HTMLElement;
  private world: WorldStateManager;
  private callbacks: SceneCallbacks;

  private renderer: THREE.WebGLRenderer;

  private lawnPatterns!: LawnPatterns;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private walk: WalkCamera | null = null;
  /** The ride the player sits in, while walking. */
  private ride: RideSession | null = null;
  /** Rideable building the player stands next to in the free walk. */
  private rideNearby: string | null = null;
  /** Name of the seat on offer when it is not the whole ride's (Schaukel, Wippe ...). */
  private rideNearbyLabel: string | null = null;
  private rideInfoKey = '';
  /** Walk camera behind the player's figure instead of in its eyes; kept between walks. */
  private thirdPerson = false;
  private playerPhase = 0;
  private playerFeet = new THREE.Vector3();
  /** Fog of the current mood before the walk camera thickens it. */
  private fogBase = 0.006;
  private controls: OrbitControls;

  private composer: EffectComposer;
  private renderPass: PrismaRenderPass;
  private bloomPass: DreamBloomPass;
  private mistPass: GroundMistPass;
  private mistSurfaceDirty = true;
  private mistDetailsDirty = true;
  private gtaoPass: DreamGTAOPass;
  private gradePass: ShaderPass;
  private readonly fxaaPass = new ShaderPass(FXAAShader);
  private gradeUniforms: DreamGradeUniforms;
  private readonly prisma: Prisma;

  private bloomEnabled = true;
  private bloomStrength = 0.5;
  private graphicsOptions = { ...DEFAULT_GRAPHICS_OPTIONS };
  private lastRenderStats: RenderStats = { fps: null, calls: 0, reflectionCalls: 0, triangles: 0, bloomActive: false };
  private perfSampleStart: number | null = null;
  private perfFrameCount = 0;
  private loggedInitialPerf = false;

  private logicalCamPos = new THREE.Vector3();
  private logicalTarget = new THREE.Vector3();
  private hasLogicalCamState = false;
  private pendingYawRemaining = 0;
  private panKeys = new Set<string>();
  private panForward = new THREE.Vector3();

  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private nightPointLights: THREE.PointLight[] = [];
  private activeLightAnchors: NightLightAnchor[] = [];
  // 0..1 how strongly windows, lanterns and orbs glow in the current mood.
  private currentGlow = 0.8;
  private activeLightDir = new THREE.Vector3(-0.7, 0.62, -0.3).normalize();

  private moistureTexture: THREE.DataTexture;
  private moistureBuffer: Uint8Array;
  private terrainMesh: THREE.Mesh;
  private terraceMesh: THREE.Mesh;
  private raisedWaterMesh: THREE.Mesh;
  private fallSheets: THREE.Mesh;
  private fallFoam: THREE.Mesh;
  private fallSpray: THREE.Points;
  private waterMesh: THREE.Mesh;

  private terrainUniforms: DreamTerrainUniforms;
  private waterUniforms: DreamWaterUniforms;
  private reflection: WaterReflection;
  private readonly waterLight = new WaterLightField();
  private readonly indirectLight = new IndirectLightField();
  private readonly reflectionExcluded: THREE.Object3D[] = [];
  private readonly buildingWater: THREE.Object3D[] = [];
  private skyUniforms: DreamSkyUniforms;
  private skyMesh: THREE.Mesh;
  private islandSkirt: THREE.Mesh | null = null;
  private terrainPreset?: WorldPresetId;
  private waterfalls: THREE.Mesh[] = [];
  private frameTime = { value: 0 };
  private cloudClock = 0;
  private lawnWindClock = 0;

  private buildingBatches = new BuildingBatches();
  private buildingsGroup = new THREE.Group();
  private propManager: InstancedPropManager;
  private atmosphere: AtmosphereParticles;
  private ambient = new AmbientMotion();
  private dreamers = new DreamerSystem();
  private nextDreamerInfo = 0;
  private followPoint = new THREE.Vector3();

  private renderKeys = new Map<string, string>();
  private lastResolver: AdjacencyResolver | null = null;
  private buildingMeshes = new Map<string, THREE.Group>();
  private buildingHeights = new Map<string, number>();
  private windCrowns: THREE.Object3D[] = [];
  private floatingOrbs: THREE.Object3D[] = [];
  private hoverers: THREE.Object3D[] = [];
  private rideAnimations: ((elapsed: number, sound: (cue: RailSound, source: THREE.Object3D) => void) => void)[] = [];
  private railSoundPosition = new THREE.Vector3();
  private playRailSound = (cue: RailSound, source: THREE.Object3D): void => {
    source.getWorldPosition(this.railSoundPosition);
    const listener = this.walk?.camera.position ?? this.logicalTarget;
    const dx = this.railSoundPosition.x - listener.x;
    const dz = this.railSoundPosition.z - listener.z;
    const distance = Math.hypot(dx, dz) * (this.walk ? 1 : 1.65 / this.camera.zoom);
    const range = 6;
    if (distance >= range) return;
    const right = this.renderPass.camera.matrixWorld.elements;
    const pan = THREE.MathUtils.clamp((dx * right[0] + dz * right[2]) / range, -0.8, 0.8);
    this.callbacks.onRailSound?.(cue, (1 - distance / range) ** 2, pan);
  };
  private springAnims: SpringAnim[] = [];

  // Sun shadow map reuse (see updateSunShadowMap)
  private shadowStale = true;
  private lastShadowUpdate = -Infinity;
  private shadowWindowX = NaN;
  private lightIsMoon = false;
  /** Half size of the sun shadow window: the whole island, or the player's surroundings. */
  private shadowHalf = SHADOW_FRUSTUM_HALF;
  private shadowWindowY = NaN;
  private shadowLightDir = new THREE.Vector3(NaN, NaN, NaN);
  private shadowMoversWere = false;
  private shadowAnimatedWas = false;
  private shadowFramesSince = 0;

  // Tool, Selection, Drag-to-Move & Dashed 3D Bounding Box
  private gridMode: GridMode = 'auto';
  private activeTool: ToolId | null = null;
  private previewRotation = 0;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private screenPointer = new THREE.Vector2();
  private wavePointer = new THREE.Vector2();
  private hasPointer = false;
  private hoveredGrid = { gx: -1, gz: -1 };

  private hoveredBuildingId: string | null = null;
  private selectedBuildingId: string | null = null;
  /** Building under the pointer at press time; it becomes the selection if the press ends as a click. */
  private pendingSelectId: string | null = null;
  /** Press on a building that turns into a grab if the pointer holds still for a moment. */
  private holdGrab: { building: PlacedBuilding; timer: number } | null = null;
  private shopVariant: ShopVariant = DEFAULT_SHOP_VARIANT;
  /** Design picked in the build menu, per building type (see `BuildingDefinition.designs`). */
  private designChoices = new Map<string, string>();
  private draggingBuilding: {
    id: string;
    type: string;
    origGridX: number;
    origGridZ: number;
    origRotation: number;
    targetGridX: number;
    targetGridZ: number;
    targetRotation: number;
    valid: boolean;
    hasMoved: boolean;
    grabOffsetX: number;
    grabOffsetZ: number;
    /** Taken by holding still: putting it back on its spot is not a click. */
    held?: boolean;
  } | null = null;

  // Dashed 3D Bounding Box + Tinted Footprint Pad
  private selectionBoxGroup = new THREE.Group();
  private dashedLines: THREE.LineSegments;
  private dashedLineMat: THREE.LineDashedMaterial;
  private selectionPadMesh: THREE.Mesh;
  private selectionPadMat: THREE.MeshBasicMaterial;
  private cachedBoxDimKey = '';

  // Ghost Preview for Build Mode
  private ghostRoot = new THREE.Group();
  private ghostModelHolder = new THREE.Group();
  private ghostPadMesh: THREE.Mesh;
  private ghostRingMat: THREE.MeshBasicMaterial;
  private ghostMeshMat: THREE.MeshStandardMaterial;
  private cachedGhostKey = '';

  private pointerDownPos = { x: 0, y: 0, button: -1 };
  private stroke: {
    slideOffset?: { x: number; z: number };
    pointerId: number; tool: BrushTool; recorded: boolean; visited: Set<number>;
    last: BrushPoint | null;
    /** Shift held at the start: demolishing a level crossing removes the path, not the rail. */
    pathOnly?: boolean;
  } | null = null;

  private burstParticles: BurstParticle[] = [];
  private burstPoints: THREE.Points;
  private burstPosAttr: THREE.BufferAttribute;
  private burstColAttr: THREE.BufferAttribute;
  private burstSizeAttr: THREE.BufferAttribute;

  private clock = new THREE.Clock();
  private animFrameId = 0;
  private unsubscribeWorld: () => void;

  constructor(
    container: HTMLElement,
    world: WorldStateManager,
    callbacks: SceneCallbacks = {}
  ) {
    this.container = container;
    this.world = world;
    this.callbacks = callbacks;
    this.prisma = new Prisma(callbacks.onPrismaChange);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    // The composer applies antialiasing only when the FXAA pass is enabled.
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // redrawn on demand, see updateSunShadowMap
    // The shadow map draws merged proxies of the building batches. The main pass list is
    // built before this runs, so swapping visibility here leaves the picture untouched.
    const shadowMap = this.renderer.shadowMap;
    const renderShadowMap = shadowMap.render.bind(shadowMap);
    shadowMap.render = (lights, scene, camera) => {
      if (!shadowMap.autoUpdate && !shadowMap.needsUpdate) return;
      this.buildingBatches.setShadowPass(true);
      try {
        renderShadowMap(lights, scene, camera);
      } finally {
        this.buildingBatches.setShadowPass(false);
      }
    };
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);

    // 2. Scene & deep indigo dusk fog
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x2c2460, 0.006);
    this.scene.fog = this.fog;

    // 3. True isometric OrthographicCamera (~35.264° elevation), corner of the island toward the viewer
    const aspect = width / height;
    this.camera = new THREE.OrthographicCamera(
      -ISO_FRUSTUM_HALF_H * aspect,
      ISO_FRUSTUM_HALF_H * aspect,
      ISO_FRUSTUM_HALF_H,
      -ISO_FRUSTUM_HALF_H,
      6,
      142
    );
    this.camera.zoom = 1.35; // close enough to read the miniatures; zoom out to see the whole island
    this.camera.updateProjectionMatrix();

    const targetStart = new THREE.Vector3(0.5, 0.2, 0.5);
    const isoOffset = ISO_CAMERA_DISTANCE / Math.sqrt(3);
    const horizontal = isoOffset * Math.SQRT2;
    this.camera.position.set(
      targetStart.x - horizontal * Math.sin(Math.PI / 4),
      targetStart.y + isoOffset,
      targetStart.z + horizontal * Math.cos(Math.PI / 4)
    );
    this.camera.lookAt(targetStart);

    // 4. OrbitControls adapted for Orthographic Isometric view
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.085;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = false;
    // Left drag moves across the map, right drag turns it; a short right click still rotates the preview
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.minZoom = 0.5;
    this.controls.maxZoom = 3.6;
    this.controls.minPolarAngle = ISO_POLAR_ANGLE - 0.12;
    this.controls.maxPolarAngle = ISO_POLAR_ANGLE + 0.12;
    this.controls.target.copy(targetStart);
    this.controls.update();

    this.logicalCamPos.copy(this.camera.position);
    this.logicalTarget.copy(this.controls.target);
    this.hasLogicalCamState = true;

    // 5. The void the diorama floats in
    const sky = createDreamBackdrop();
    this.skyMesh = sky.mesh;
    this.skyUniforms = sky.uniforms;
    Object.assign(this.skyUniforms, this.prisma.uniforms);
    this.scene.add(this.skyMesh);

    // 6. Lighting: violet hemisphere shadows, warm peach key light from the upper left,
    //    pink fill on the opposite faces and max. 6 glow PointLights.
    this.hemiLight = new THREE.HemisphereLight(0x8a7fd6, 0x3a4a46, 1.15);
    this.scene.add(this.hemiLight);

    this.fillLight = new THREE.DirectionalLight(0xff9fc0, 0.6);
    this.fillLight.position.set(18, 14, 30);
    this.scene.add(this.fillLight);

    this.sunLight = new THREE.DirectionalLight(0xffb48a, 2.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(SHADOW_MAP_RES, SHADOW_MAP_RES);
    this.sunLight.shadow.camera.near = 12;
    this.sunLight.shadow.camera.far = 100;
    this.sunLight.shadow.camera.left = -SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.right = SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.top = SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.bottom = -SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.bias = -0.00018;
    this.sunLight.shadow.normalBias = 0.016;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    for (let i = 0; i < MAX_NIGHT_POINT_LIGHTS; i++) {
      const pl = new THREE.PointLight(0xffa86a, 0, 6.5, 1.6);
      pl.castShadow = false;
      pl.visible = false;
      this.nightPointLights.push(pl);
      this.scene.add(pl);
    }

    // 7. Moisture texture + meadow terrain + mirror water
    const moistureObj = createMoistureDataTexture();
    this.moistureTexture = moistureObj.texture;
    this.moistureBuffer = moistureObj.buffer;

    this.lawnPatterns = new LawnPatterns(this.renderer, TERRAIN_SPAN);
    const terrainMatObj = createDreamTerrainMaterial(this.moistureTexture, TERRAIN_SPAN, VOLCANO, this.lawnPatterns);
    this.terrainUniforms = terrainMatObj.uniforms;

    const waterMatObj = createDreamWaterMaterial(this.moistureTexture, TERRAIN_SPAN);
    this.waterUniforms = waterMatObj.uniforms;

    const meshes = buildTerrainMeshes(terrainMatObj.material, waterMatObj.material);
    this.terrainMesh = meshes.terrainMesh;
    this.waterMesh = meshes.waterMesh;
    this.scene.add(this.terrainMesh);
    this.scene.add(this.waterMesh);

    // Raised, buildable terraces share the meadow material (tops = moss, walls = rock).
    this.terraceMesh = new THREE.Mesh(new THREE.BufferGeometry(), terrainMatObj.material);
    this.terraceMesh.name = 'DreamTerraces';
    this.terraceMesh.castShadow = true;
    this.terraceMesh.receiveShadow = true;
    this.terraceMesh.renderOrder = TERRAIN_RENDER_ORDER;
    this.scene.add(this.terraceMesh);

    // Streams dug on terraces, and the waterfalls where they spill to a lower level
    this.raisedWaterMesh = new THREE.Mesh(new THREE.BufferGeometry(), createRaisedWaterMaterial(waterMatObj.material));
    this.raisedWaterMesh.name = 'RaisedStreams';
    this.raisedWaterMesh.renderOrder = 1;
    this.raisedWaterMesh.userData.noAO = true;
    const fallMats = createTerraceFallMaterials(this.frameTime, dreamFxUniforms.uGlow);
    this.fallSheets = new THREE.Mesh(new THREE.BufferGeometry(), fallMats.sheet);
    this.fallFoam = new THREE.Mesh(new THREE.BufferGeometry(), fallMats.foam);
    this.fallSpray = new THREE.Points(new THREE.BufferGeometry(), fallMats.spray);
    this.fallSheets.renderOrder = 2;
    this.fallFoam.renderOrder = 2;
    this.fallSpray.renderOrder = 3;
    for (const o of [this.fallSheets, this.fallFoam, this.fallSpray]) {
      o.userData.noAO = true;
      o.frustumCulled = false;
    }
    this.scene.add(this.raisedWaterMesh, this.fallSheets, this.fallFoam, this.fallSpray);

    // 8. Buildings and shared prop batches
    indirectFx.uDreamLawn.value = this.graphicsOptions.dreamLawn;
    indirectFx.uSoftMeadow.value = this.graphicsOptions.softMeadow;
    this.terrainUniforms.uMeadowFlowers.value = this.graphicsOptions.meadowFlowers;
    this.propManager = new InstancedPropManager();
    this.propManager.setShoreGrassVisible(this.graphicsOptions.shoreGrass);
    this.scene.add(this.buildingsGroup, this.buildingBatches.root);
    this.scene.add(this.propManager.root);

    // 9. Dusk fog banks, drifting light orbs & stardust
    this.atmosphere = new AtmosphereParticles();
    this.scene.add(this.atmosphere.root);
    // Pollen/fireflies, blossom petals and soap bubbles
    this.scene.add(this.ambient.root);
    this.scene.add(this.dreamers.root);

    // 10. Dashed 3D Selection / Preview Bounding Box + Tinted Footprint Pad
    this.dashedLineMat = new THREE.LineDashedMaterial({
      color: 0xfff8eb,
      dashSize: 0.14,
      gapSize: 0.09,
      transparent: true,
      opacity: 0.92,
      depthTest: true
    });
    const initEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.dashedLines = new THREE.LineSegments(initEdges, this.dashedLineMat);
    this.dashedLines.computeLineDistances();
    this.dashedLines.renderOrder = 3;

    this.selectionPadMat = new THREE.MeshBasicMaterial({
      color: 0xfff4d6,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const selPadGeo = new THREE.PlaneGeometry(1, 1);
    selPadGeo.rotateX(-Math.PI / 2);
    this.selectionPadMesh = new THREE.Mesh(selPadGeo, this.selectionPadMat);
    this.selectionPadMesh.position.y = 0.025;
    this.selectionPadMesh.renderOrder = 2;

    this.selectionBoxGroup.add(this.selectionPadMesh);
    this.selectionBoxGroup.add(this.dashedLines);
    this.selectionBoxGroup.visible = false;
    this.scene.add(this.selectionBoxGroup);

    // 11. Ghost Preview Setup
    this.ghostMeshMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x1e6b3a,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.58,
      roughness: 0.5,
      depthWrite: false
    });

    this.ghostRingMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    const padGeo = new THREE.PlaneGeometry(1, 1);
    padGeo.rotateX(-Math.PI / 2);
    this.ghostPadMesh = new THREE.Mesh(padGeo, this.ghostRingMat);
    this.ghostPadMesh.position.y = 0.03;
    this.ghostPadMesh.renderOrder = 3;

    this.ghostRoot.add(this.ghostPadMesh);
    this.ghostRoot.add(this.ghostModelHolder);
    this.ghostRoot.visible = false;
    this.scene.add(this.ghostRoot);

    // 12. Petal / sparkle burst particles
    const burstSetup = this.createBurstSystem();
    this.burstPoints = burstSetup.points;
    this.burstPosAttr = burstSetup.posAttr;
    this.burstColAttr = burstSetup.colAttr;
    this.burstSizeAttr = burstSetup.sizeAttr;
    this.scene.add(this.burstPoints);
    this.reflection = new WaterReflection(this.waterUniforms, this.terrainUniforms.uGridOpacity, this.reflectionExcluded);

    // HDR scene effects followed by optional screen-space antialiasing.
    const composerTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthTexture: new THREE.DepthTexture(width, height)
    });
    this.composer = new EffectComposer(this.renderer, composerTarget);
    // The composer clones its first target. Give the second target its own
    // depth source so the mist never samples a texture attached to its output.
    this.composer.renderTarget2.depthTexture = new THREE.DepthTexture(width, height);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.composer.setSize(width, height);

    this.renderPass = new PrismaRenderPass(this.scene, this.camera, this.prisma.uniforms);
    this.mistPass = new GroundMistPass(this.camera, this.moistureTexture, TERRAIN_SPAN);

    // Soft ambient occlusion grounds the miniature buildings.
    this.gtaoPass = new DreamGTAOPass(this.scene, this.camera, width, height);
    bindPrismaMotion(this.gtaoPass.normalMaterial, this.prisma.uniforms);
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.45,
      distanceExponent: 1.4,
      thickness: 1.2,
      scale: 1.0,
      samples: 12,
      distanceFallOff: 1.0,
      screenSpaceRadius: false
    });
    this.gtaoPass.blendIntensity = 0.85;

    // High threshold keeps the glow local to light sources and water glints.
    this.bloomPass = new DreamBloomPass(
      new THREE.Vector2(Math.max(1, width >> 1), Math.max(1, height >> 1)),
      0.5,
      0.65,
      1.05,
      this.prisma.uniforms
    );

    const gradeObj = createDreamGradePass(this.prisma.uniforms);
    this.gradePass = gradeObj.pass;
    Object.assign(this.gradePass.uniforms, this.renderPass.trailUniforms);
    this.gradeUniforms = gradeObj.uniforms;

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.mistPass);
    this.composer.addPass(this.gtaoPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.fxaaPass);

    // 14. Initial world sync
    this.rebuildTerrain();
    this.syncObjects({});
    this.applyAtmosphere();

    this.unsubscribeWorld = this.world.subscribe((ev) => {
      if (this.walk && (ev.worldChanged || ev.terrainChanged || ev.buildingsChanged)) this.endWalk();
      if (ev.worldChanged) {
        this.finishStroke();
        this.cancelHoldGrab();
        this.hasPointer = false;
        this.selectedBuildingId = this.pendingSelectId = this.hoveredBuildingId = null;
        this.cancelBuildingDrag();
        this.clearDreamerSelection();
        this.setActiveTool(null);
      }
      if (ev.terrainChanged) {
        this.rebuildTerrain();
      } else if (ev.buildingsChanged) {
        gradeBuildingPads(this.terrainMesh.geometry, this.world.getData().buildings);
      }
      if (ev.buildingsChanged) {
        this.syncObjects(ev);
      }
      if (ev.atmosphereChanged) {
        this.applyAtmosphere();
      }
      this.updateHoverAndPreview();
    });

    (window as unknown as { __dreamGetRenderStats?: () => RenderStats }).__dreamGetRenderStats =
      () => this.getRenderStats();
    // Debug handle for inspecting the Träumer simulation from the console
    (window as unknown as { __dreamers?: DreamerSystem }).__dreamers = this.dreamers;
    if ((import.meta as unknown as { env: { DEV: boolean } }).env.DEV) (window as unknown as { __dreamScene?: SceneManager }).__dreamScene = this; // TEMP perf probe

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
    dom.addEventListener('pointerdown', this.onPointerDown, true);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.finishStroke);
    dom.addEventListener('lostpointercapture', this.finishStroke);
    dom.addEventListener('pointerleave', this.onPointerLeave);
    dom.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearPanKeys);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('resize', this.handleResize);

    this.handleResize();
    this.animate();
  }

  public setReflectionQuality(quality: ReflectionQuality): void {
    waterLightFx.uLocalReflections.value = quality !== 'off';
    this.reflection.setQuality(quality);
  }

  public isBloomEnabled(): boolean {
    return this.bloomEnabled;
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    this.updateBloomActivation();
  }

  public rotateCameraStep(direction: 1 | -1): void {
    this.pendingYawRemaining += direction * (Math.PI * 0.5);
    this.callbacks.onActionSound?.('rotate');
  }

  public beginWalk(): boolean {
    if (this.walk) return true;
    if (this.stroke || this.draggingBuilding) return false;
    const walk = new WalkCamera(this.world, this.dreamers, (x, z) => this.groundAt(x, z), id => this.buildingMeshes.get(id));
    const origin = this.dreamers.selectedPosition(this.followPoint) ?? this.logicalTarget;
    if (!walk.place(origin, this.camera.getWorldDirection(new THREE.Vector3()))) return false;
    this.enterWalk(walk);
    return true;
  }

  /** Looks through the selected Träumer's eyes while it goes about its day. */
  public beginEyes(): boolean {
    if (this.walk || this.stroke || this.draggingBuilding) return false;
    if (!this.dreamers.watchSelected()) return false;
    const walk = new WalkCamera(this.world, this.dreamers, (x, z) => this.groundAt(x, z), id => this.buildingMeshes.get(id));
    walk.attachEyes(() => this.dreamers.getEyeView());
    this.enterWalk(walk);
    this.emitEyeInfo();
    return true;
  }

  /** From a Träumer's eyes into the free walk, right where it stands. */
  public releaseEyes(notice?: string): void {
    const walk = this.walk;
    if (!walk?.watching || this.ride) return;
    this.dreamers.stopWatching(false);
    if (!walk.releaseEyes(!!notice)) {
      this.endWalk();
      return;
    }
    this.emitEyeInfo();
    if (notice) this.callbacks.onNotice?.(notice);
  }

  private emitEyeInfo(): void {
    this.callbacks.onEyeInfo?.(this.walk?.watching && !this.ride ? this.dreamers.getWatchedInfo() : null);
  }

  private enterWalk(walk: WalkCamera): void {
    walk.setThirdPerson(this.thirdPerson);
    this.dreamers.showWatched(this.thirdPerson);
    walk.camera.aspect = this.gradeUniforms.uAspect.value;
    walk.camera.updateProjectionMatrix();
    this.cancelHoldGrab();
    this.selectedBuildingId = this.pendingSelectId = this.hoveredBuildingId = null;
    this.clearDreamerSelection();
    this.onPointerLeave();
    this.pendingYawRemaining = 0;
    this.setWalkCamera(walk);
  }

  public endWalk(): void {
    if (!this.walk) return;
    const watching = this.walk.watching && !this.ride;
    this.leaveRideState();
    this.setWalkCamera(null);
    if (watching) {
      // Back in the diorama with the Träumer still picked out, its card open again
      this.dreamers.stopWatching(true);
      this.emitEyeInfo();
      this.emitDreamerInfo();
    }
  }

  public lookAround(dx: number, dy: number): void {
    const scale = 2.4 / Math.max(320, this.container.clientHeight);
    this.walk?.look(dx * scale, dy * scale);
  }

  public walkInput(right: number, forward: number): void {
    this.walk?.stick.set(right, forward);
  }

  public walkJump(): void {
    this.walk?.jump();
  }

  /** V in the walk: first person, or looking on from just behind. */
  public toggleThirdPerson(): void {
    this.prisma.resetTrails();
    this.thirdPerson = !this.thirdPerson;
    this.walk?.setThirdPerson(this.thirdPerson);
    this.dreamers.showWatched(this.thirdPerson);
    this.callbacks.onWalkViewChange?.(this.thirdPerson);
  }

  /** The player's own figure, seen in third person: on foot or in the ride seat. */
  private placePlayerFigure(dt: number): void {
    const walk = this.walk;
    if (!walk || walk.boomLength < 0.2 || (walk.watching && !this.ride)) {
      this.dreamers.placePlayer(null);
      return;
    }
    const feet = this.playerFeet;
    if (this.ride) {
      const view = this.ride.pose();
      feet.copy(view.position);
      feet.y -= this.ride.profile.eyeLift;
      this.dreamers.placePlayer(feet, view.heading, 0.85);
      return;
    }
    feet.copy(walk.head);
    feet.y -= EYE_HEIGHT;
    this.playerPhase = walk.moving ? this.playerPhase + dt * (this.panKeys.has('shift') ? 15 : 9) : 0;
    this.dreamers.placePlayer(feet, walk.camera.rotation.y + Math.PI, 1.3, walk.moving ? this.playerPhase : -1);
  }

  /** E in the walk: board the ride nearby, or step off once the seat is low enough. */
  public toggleRide(): void {
    const walk = this.walk;
    if (!walk) return;
    const ride = this.ride;
    if (ride) {
      if (!ride.canLeave()) {
        this.callbacks.onNotice?.(`${ride.profile.texts?.wait ?? RIDE_TEXTS[ride.profile.kind].wait} Esc führt jederzeit zum Diorama.`);
        return;
      }
      walk.leaveTo(ride.exit);
      this.leaveRideState();
      return;
    }
    if (walk.watching || !this.rideNearby) return;
    const id = this.rideNearby;
    const building = this.world.getData().buildings.find(b => b.id === id);
    const profile = building && RIDE_PROFILES[building.type];
    if (!profile) return;
    const seat = boardingSeat(this.dreamers.seatsOf(id), profile.kind, s => this.dreamers.isSeatTaken(s), walk.head, profile.reach);
    if (!seat) {
      this.callbacks.onNotice?.(profile.noSeat ?? (profile.kind === 'gondola' ? 'Alle Gondeln sind gerade besetzt.'
        : profile.kind === 'track' ? 'Gerade kann niemand einsteigen. Warte, bis der nächste Zug in der Station hält.'
          : 'Gerade ist kein Platz frei.'));
      return;
    }
    // Look out of the side of the cabin the player already faces
    const face = seat.face.clone().transformDirection(seat.object.matrixWorld);
    const look = walk.camera.getWorldDirection(new THREE.Vector3());
    // Swings and roundabouts are ridden facing forward
    const facing = profile.kind !== 'gondola' || face.x * look.x + face.z * look.z >= 0 ? 1 : -1;
    const session = new RideSession(id, profile, seat, facing, walk.head.clone(), walk.camera.rotation.y);
    this.ride = session;
    this.dreamers.reserveSeat(seat);
    walk.attachEyes(() => session.pose(), true);
    this.rideNearby = null;
    this.emitRideInfo();
  }

  private leaveRideState(): void {
    if (!this.ride) return;
    this.ride = null;
    this.dreamers.reserveSeat(null);
    this.emitRideInfo();
  }

  /** Looks for a rideable building beside the player in the free walk. */
  private findRideNearby(): string | null {
    const walk = this.walk;
    if (!walk || walk.watching) return null;
    const p = walk.head;
    let best: string | null = null, bestDist = 2.4 * 2.4;
    this.rideNearbyLabel = null;
    for (const b of this.world.getData().buildings) {
      const profile = RIDE_PROFILES[b.type];
      if (!profile) continue;
      // Any seat of the ride marks where to stand; the lowest one for a wheel,
      // the nearest free one on a playground
      const seat = profile.reach !== undefined
        ? boardingSeat(this.dreamers.seatsOf(b.id), 'rotor', s => this.dreamers.isSeatTaken(s), p, profile.reach)
        : boardingSeat(this.dreamers.seatsOf(b.id), profile.kind === 'gondola' ? 'gondola' : 'rotor', () => false);
      if (!seat) continue;
      if (profile.reach !== undefined) {
        this.rideNearbyLabel = seat.label ?? profile.label;
        return b.id;
      }
      const at = seat.object.getWorldPosition(this.followPoint);
      const dist = (at.x - p.x) ** 2 + (at.z - p.z) ** 2;
      if (dist < bestDist && Math.abs(at.y - p.y) < 1.2) {
        bestDist = dist;
        best = b.id;
      }
    }
    return best;
  }

  private emitRideInfo(): void {
    const ride = this.ride;
    let info: RideInfo | null = null;
    if (ride) {
      const canLeave = ride.canLeave(), base = RIDE_TEXTS[ride.profile.kind], own = ride.profile.texts;
      info = {
        label: ride.seat.label ?? ride.profile.label, riding: true, canLeave,
        status: canLeave ? own?.resting ?? base.resting : own?.moving ?? base.moving, wait: own?.wait ?? base.wait
      };
    }
    else if (this.rideNearby && this.walk && !this.walk.watching) {
      const type = this.world.getData().buildings.find(b => b.id === this.rideNearby)?.type;
      const profile = type ? RIDE_PROFILES[type] : undefined;
      if (profile) info = { label: this.rideNearbyLabel ?? profile.label, riding: false, canLeave: false, status: '', wait: '' };
    }
    const key = info ? `${info.label}|${info.riding}|${info.canLeave}` : '';
    if (key === this.rideInfoKey) return;
    this.rideInfoKey = key;
    this.callbacks.onRideInfo?.(info);
  }

  private setWalkCamera(walk: WalkCamera | null): void {
    this.prisma.resetTrails();
    this.walk = walk;
    this.panKeys.clear();
    this.controls.enabled = !walk;
    this.renderPass.camera = walk?.camera ?? this.camera;
    // These passes reconstruct depth or mirror the original orthographic camera.
    // Keep the material contact shade, water's sky reflection and colour passes.
    this.mistPass.enabled = !walk && this.graphicsOptions.extendedMist;
    this.gtaoPass.enabled = !walk && this.graphicsOptions.contactShadows;
    this.waterUniforms.uReflectionActive.value = false;
    this.reflection.invalidate();
    if (walk) this.terrainUniforms.uGridOpacity.value = 0;
    else this.setGridMode(this.gridMode);
    this.applyAtmosphere();
    this.rideNearby = null;
    this.emitRideInfo();
    if (!walk) this.dreamers.placePlayer(null);
    this.callbacks.onWalkingChange?.(!!walk);
  }

  public setDreamerFollow(on: boolean): void {
    this.dreamers.setFollow(on);
    this.emitDreamerInfo();
  }

  public clearDreamerSelection(): void {
    this.dreamers.select(null);
    this.emitDreamerInfo();
  }

  private emitDreamerInfo(): void {
    this.callbacks.onDreamerInfo?.(this.dreamers.getSelectedInfo());
  }

  public getRenderStats(): RenderStats {
    return { ...this.lastRenderStats, dreamers: this.dreamers.getStats() };
  }

  public setGraphicsOption(option: GraphicsOption, enabled: boolean): void {
    this.graphicsOptions[option] = enabled;
    switch (option) {
      case 'shoreGrass':
        this.propManager.setShoreGrassVisible(enabled);
        this.shadowStale = true;
        this.reflection.invalidate();
        break;
      case 'dreamLawn':
        indirectFx.uDreamLawn.value = enabled;
        this.reflection.invalidate();
        break;
      case 'meadowFlowers':
        this.terrainUniforms.uMeadowFlowers.value = enabled;
        this.reflection.invalidate();
        break;
      case 'softMeadow':
        indirectFx.uSoftMeadow.value = enabled;
        this.reflection.invalidate();
        break;
      case 'lightBalance':
        this.applyAtmosphere();
        this.reflection.invalidate();
        break;
      case 'materialShimmer':
        shimmerFx.uMaterialShimmer.value = enabled;
        this.reflection.invalidate();
        break;
      case 'extendedMist':
        this.mistPass.enabled = enabled;
        break;
      case 'indirectLight':
        indirectFx.uIndirectLight.value = enabled;
        this.reflection.invalidate();
        break;
      case 'waterLight':
        waterLightFx.uWaterLight.value = enabled;
        this.reflection.invalidate();
        break;
      case 'filmGlow':
        this.updateBloomActivation();
        break;
      case 'antialias':
        this.fxaaPass.enabled = enabled;
        break;
      case 'contactShadows':
        this.gtaoPass.enabled = enabled;
        this.terrainUniforms.uContactShade.value = Number(enabled);
        this.waterUniforms.uContactShade.value = Number(enabled);
        break;
      case 'vignette':
        this.gradeUniforms.uVignette.value = enabled ? 0.35 : 0;
        break;
      case 'dreamGrade':
        this.gradeUniforms.uSplitTone.value = enabled ? 1 : 0;
        break;
      case 'colorDrift':
        cloudFx.uColorDrift.value = enabled;
        break;
      case 'prismLight':
        this.gradeUniforms.uPrismLight.value = enabled ? 1.75 : 0;
        break;
      case 'dreamWaves':
        this.updateWaveStrength(this.world.getData().atmosphere.windStrength);
        break;
      case 'surrealRedesign':
        // Only the 3D look is rebuilt; the world state stays untouched
        setSurrealRedesign(enabled);
        this.cachedGhostKey = '';
        this.syncObjects({});
        break;
    }
  }

  private updateBloomActivation(): void {
    this.bloomPass.enabled = this.bloomEnabled || this.graphicsOptions.filmGlow;
    this.bloomPass.strength = this.bloomEnabled ? this.bloomStrength : 0;
    this.waterUniforms.uBloomThreshold.value = this.bloomEnabled ? this.bloomPass.threshold : 0;
  }

  public setGridMode(mode: GridMode): void {
    this.gridMode = mode;
    this.terrainUniforms.uGridOpacity.value =
      mode === 'on' || (mode === 'auto' && this.activeTool !== null) ? 0.22 : 0;
  }

  public setActiveTool(tool: ToolId | null): void {
    if (tool !== null) this.dreamers.hover(null, this.camera, 1, 1);
    this.finishStroke();
    this.activeTool = tool;
    this.setGridMode(this.gridMode);
    this.cachedGhostKey = '';
    if (tool !== null) {
      this.selectedBuildingId = null;
      this.callbacks.onFloatingTooltip?.({
        visible: false,
        x: 0,
        y: 0,
        title: '',
        subtitle: ''
      });
    }
    this.updateHoverAndPreview();
  }

  public setShopVariant(variant: ShopVariant): void {
    if (this.shopVariant === variant) return;
    this.shopVariant = variant;
    if (this.activeTool === SHOP_TYPE) this.updateHoverAndPreview();
  }

  /** Pick the look new buildings of this type get (build menu design picker). */
  public setDesign(type: string, design: string): void {
    if (this.designChoices.get(type) === design) return;
    this.designChoices.set(type, design);
    if (this.activeTool === type) this.updateHoverAndPreview();
  }

  private designFor(type: string): string | undefined {
    const designs = getBuildingDefinition(type)?.designs;
    if (!designs) return undefined;
    const chosen = this.designChoices.get(type);
    return designs.some(d => d.id === chosen && !d.hidden) ? chosen : designs[0].id;
  }

  private buildToolPreview(def: BuildingDefinition, seed: number, level: number, upperSection = false): THREE.Group {
    return def.id === SHOP_TYPE
      ? buildShopModule(seed, level, { shopVariants: [this.shopVariant], upperSection })
      : meshBuilder(def, this.designFor(def.id))(seed, level);
  }

  public getActiveTool(): ToolId | null {
    return this.activeTool;
  }

  public getPreviewRotation(): number {
    return this.previewRotation;
  }

  public rotatePreview(): void {
    if (this.draggingBuilding) {
      this.draggingBuilding.targetRotation = (this.draggingBuilding.targetRotation + 1) % 4;
      this.draggingBuilding.hasMoved = true;
      this.callbacks.onActionSound?.('rotate');
      this.updateDraggingState();
      return;
    }
    this.previewRotation = (this.previewRotation + 1) % 4;
    this.callbacks.onActionSound?.('rotate');
    this.updateHoverAndPreview();
  }

  private updateBuildingDrawMatrices(): void {
    // Both the animation and screenshot paths arrive here after all world edits.
    if (this.mistPass.enabled) {
      if (this.mistSurfaceDirty) this.updateMistSurface();
      if (this.mistDetailsDirty) {
        this.mistPass.updateDetails(this.world.getData().buildings, this.buildingMeshes);
        this.mistDetailsDirty = false;
      }
    }
    if (indirectFx.uIndirectLight.value && this.indirectLight.dirty && this.lastResolver) {
      this.indirectLight.update(this.world.getData(), this.buildingsGroup, this.lastResolver.occupancy,
        (x, z) => this.groundAt(x, z));
    }
    this.buildingsGroup.updateMatrixWorld();
    this.buildingBatches.update();
  }

  private renderComposedScene(): void {
    filmGlowFx.uFilmGlow.value = this.graphicsOptions.filmGlow;
    this.renderPass.followPoint = this.walk && this.walk.boomLength >= 0.2 ? this.walk.head : null;
    try {
      this.composer.render();
    } finally {
      filmGlowFx.uFilmGlow.value = false;
    }
  }

  public captureScreenshot(): string {
    const prevGhost = this.ghostRoot.visible;
    const prevSel = this.selectionBoxGroup.visible;
    const prevGrid = this.terrainUniforms.uGridOpacity.value;
    this.ghostRoot.visible = false;
    this.selectionBoxGroup.visible = false;
    if (this.gridMode === 'auto') this.terrainUniforms.uGridOpacity.value = 0;
    try {
      this.updateBuildingDrawMatrices();
      this.renderer.shadowMap.needsUpdate = true; // exact shadows for the picture
      if (!this.walk) this.reflection.render(this.renderer, this.scene, this.camera, this.clock.elapsedTime, true);
      this.renderComposedScene();
      return this.renderer.domElement.toDataURL('image/png');
    } finally {
      this.ghostRoot.visible = prevGhost;
      this.selectionBoxGroup.visible = prevSel;
      this.terrainUniforms.uGridOpacity.value = prevGrid;
    }
  }

  private setDashedSelectionBox(
    worldX: number,
    baseY: number,
    worldZ: number,
    w: number,
    height: number,
    d: number,
    lineColorHex = 0xfff8eb,
    padColorHex = 0xfff4d6,
    padOpacity = 0.18
  ): void {
    const bw = w + 0.06;
    const bh = Math.max(0.32, height);
    const bd = d + 0.06;
    const dimKey = `${bw.toFixed(2)}_${bh.toFixed(2)}_${bd.toFixed(2)}`;

    if (this.cachedBoxDimKey !== dimKey) {
      this.cachedBoxDimKey = dimKey;
      const box = new THREE.BoxGeometry(bw, bh, bd);
      box.translate(0, bh * 0.5, 0);
      const edges = new THREE.EdgesGeometry(box);
      box.dispose();
      this.dashedLines.geometry.dispose();
      this.dashedLines.geometry = edges;
      this.dashedLines.computeLineDistances();
    }

    this.dashedLineMat.color.setHex(lineColorHex);
    this.selectionPadMat.color.setHex(padColorHex);
    this.selectionPadMat.opacity = padOpacity;
    this.selectionPadMesh.scale.set(w + 0.04, 1, d + 0.04);

    this.selectionBoxGroup.position.set(worldX, baseY + 0.012, worldZ);
    this.selectionBoxGroup.visible = true;
  }

  private projectWorldToScreen(worldPos: THREE.Vector3): { x: number; y: number } {
    const projected = worldPos.clone().project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return {
      x: Math.round((projected.x * 0.5 + 0.5) * w),
      y: Math.round((-projected.y * 0.5 + 0.5) * h)
    };
  }

  /** Live Träumer lines for the tooltip: residents first, then who is there. */
  private occupancyInfo(b: PlacedBuilding): string | undefined {
    const o = this.dreamers.occupancy(b.id);
    if (!o) return undefined;
    const lines: string[] = [];
    if (o.residents) {
      const out = o.residents - o.atHome;
      const whereabouts = o.residents === 1 ? (out ? 'unterwegs' : 'zu Hause')
        : !out ? 'alle zu Hause'
        : out === o.residents ? 'alle unterwegs'
        : `${out} unterwegs`;
      lines.push(`${o.residents} Träumer ${o.residents === 1 ? 'wohnt' : 'wohnen'} hier · ${whereabouts}`);
    }
    const isShop = storeyType(b, 0) === SHOP_TYPE;
    const parts: string[] = [];
    const add = (n: number, one: string, many: string) => {
      if (n) parts.push(`${n} ${n === 1 ? one : many}`);
    };
    add(o.inside, 'kauft gerade ein', 'kaufen gerade ein');
    add(o.seated, isShop ? 'sitzt draußen' : 'sitzt hier', isShop ? 'sitzen draußen' : 'sitzen hier');
    add(o.riding, 'Fahrgast', 'Fahrgäste');
    add(o.queued, 'wartet', 'warten');
    add(o.visiting, 'verweilt hier', 'verweilen hier');
    if (parts.length) lines.push(parts.join(' · '));
    return lines.join('\n') || undefined;
  }

  private emitBuildingTooltip(
    b: PlacedBuilding,
    worldX: number,
    baseY: number,
    worldZ: number,
    fpW: number,
    fpD: number,
    subtitleOverride?: string
  ): void {
    const def = getBuildingDefinition(b.type);
    if (!def) return;

    const context = this.lastResolver?.contexts.get(b.id);
    const ensemble = def.stackable ? context?.ensemble : undefined;
    const shopFloor = topShopFloor(b);
    const shopName = shopFloor >= 0 ? shopVariantLabel(shopVariantAt(b, shopFloor)) : '';
    const title = b.storeys
      ? `${shopName || 'Glas & Wohnen'} · ${b.level}/${def.maxLevel} Geschosse`
      : ensemble
      ? `${shopName || ensemble.label}${ensemble.size > 1 ? ` · ${ensemble.size} Module` : ''} · ${b.level}/${def.maxLevel} Geschosse`
      : def.maxLevel > 1 ? `${def.label} (Stufe ${b.level}/${def.maxLevel})` : def.label;
    const clickHint = context?.showStationClock !== undefined
      ? surrealMode() && context.showStationClock && !context.raisedStationClock
        ? 'Klick: Uhr höher schweben lassen • '
        : `Klick: ${surrealMode() ? 'Schwebeuhr' : 'Uhrturm'} ${context.showStationClock ? 'ausblenden' : 'einblenden'} • `
      : def.stackable
      ? b.level < def.maxLevel ? 'Mit Bauwerkzeug klicken: Aufstocken • ' : ''
      : b.level < def.maxLevel ? 'Klick: Ausbauen • '
      : shopFloor < 0 && def.supportsVariantCycle ? 'Klick: Variante • ' : '';
    const station = context?.station;
    const features = [station?.halls && 'Glasbahnhof', station?.counters && 'Bahnsteigschalter', station?.park && 'Parkvorplatz'].filter(Boolean);
    const status = features.length ? features.join(' · ') + ' · ' : context?.slideRoute
      ? context.slideRoute.flowing ? 'Wasser läuft · ' : 'Turm und Becken verbinden · '
      : context?.coasterRoute
      ? context.coasterRoute.closed ? 'Rundkurs geschlossen · ' : 'Schienen als Rundkurs zur Station zurückführen · '
      : context?.railRoute
      ? context.railRoute.height > 0.16 ? 'Auf dem Viadukt · ' : ''
      : context?.retailPassages?.some(Boolean) ? 'Offene Ladenpassage · '
      : b.type === SHOP_TYPE && context?.pavedNeighborMask ? 'Eingang am Traumpfad · ' : '';
    const selected = b.id === this.selectedBuildingId;
    const moon = context?.storeyDesigns?.includes('moon') ? moonPalette(b.seed) : undefined;
    const variantHint = selected && def.stackable
      ? shopFloor >= 0 ? 'Klick: Ladenart • '
        : moon && def.supportsVariantCycle ? `${moon.name} • Klick: Farbe wechseln • `
        : def.supportsVariantCycle ? 'Klick: Variante • ' : ''
      : shopFloor >= 0 ? 'Umschalt+Klick: Ladenart • ' : '';
    const stackHint = def.stackable ? clickHint : '';
    const subtitle = subtitleOverride ?? (selected
      ? `${status}${clickHint}${variantHint}Ziehen: Verschieben`
      : `${status}${stackHint}${variantHint}Klick: Auswählen • Kurz halten und ziehen: Verschieben`);

    // Above the roof, so the building itself stays free to click
    const top = this.buildingHeights.get(b.id) ?? 0.9;
    const screen = this.projectWorldToScreen(new THREE.Vector3(worldX, baseY + top, worldZ));
    this.callbacks.onFloatingTooltip?.({
      visible: true,
      x: THREE.MathUtils.clamp(screen.x, 110, Math.max(120, this.container.clientWidth - 110)),
      y: THREE.MathUtils.clamp(screen.y - 12, 110, Math.max(120, this.container.clientHeight - 20)),
      title,
      subtitle,
      // Not while dragging: the override then talks about the drop spot
      info: subtitleOverride ? undefined : this.occupancyInfo(b)
    });
  }

  private createBurstSystem() {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(MAX_BURST_PARTICLES * 3);
    const colors = new Float32Array(MAX_BURST_PARTICLES * 3);
    const sizes = new Float32Array(MAX_BURST_PARTICLES);

    const posAttr = new THREE.BufferAttribute(positions, 3);
    const colAttr = new THREE.BufferAttribute(colors, 3);
    const sizeAttr = new THREE.BufferAttribute(sizes, 1);

    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', colAttr);
    geo.setAttribute('aSize', sizeAttr);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      vertexShader: /* glsl */ `
        attribute float aSize;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * 16.0;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          if (length(gl_PointCoord - vec2(0.5)) > 0.5) discard;
          gl_FragColor = vec4(vColor * 1.4, 0.85 * (1.0 - smoothstep(0.25, 0.5, length(gl_PointCoord - 0.5))));
        }
      `
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 4;
    return { points, posAttr, colAttr, sizeAttr };
  }

  private spawnBurst(
    worldX: number,
    worldY: number,
    worldZ: number,
    footprintRadius = 0.6,
    palette: 'petal' | 'water' | 'gold' = 'petal'
  ): void {
    const count = Math.min(34, Math.round(14 + footprintRadius * 12));
    for (let i = 0; i < count; i++) {
      if (this.burstParticles.length >= MAX_BURST_PARTICLES) {
        this.burstParticles.shift();
      }
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * footprintRadius * 0.75;
      const speed = 0.7 + Math.random() * 1.35;

      const col =
        palette === 'water'
          ? new THREE.Color().setHSL(0.5 + Math.random() * 0.06, 0.5, 0.72)
          : palette === 'gold'
          ? new THREE.Color().setHSL(0.08 + Math.random() * 0.04, 0.9, 0.7)
          : new THREE.Color().setHSL(0.92 + Math.random() * 0.1, 0.65, 0.8);

      this.burstParticles.push({
        pos: new THREE.Vector3(
          worldX + Math.cos(angle) * dist,
          worldY + 0.06 + Math.random() * 0.08,
          worldZ + Math.sin(angle) * dist
        ),
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          0.9 + Math.random() * 1.25,
          Math.sin(angle) * speed
        ),
        age: 0,
        maxAge: 0.42 + Math.random() * 0.3,
        size: 0.2 + Math.random() * 0.22,
        color: col
      });
    }
  }

  private updateBurstParticles(dt: number): void {
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const p = this.burstParticles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.burstParticles.splice(i, 1);
        continue;
      }
      p.vel.y -= 3.2 * dt;
      p.vel.multiplyScalar(0.96);
      p.pos.addScaledVector(p.vel, dt);
    }

    for (let i = 0; i < MAX_BURST_PARTICLES; i++) {
      if (i < this.burstParticles.length) {
        const p = this.burstParticles[i];
        const life = 1.0 - p.age / p.maxAge;
        this.burstPosAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
        this.burstColAttr.setXYZ(i, p.color.r, p.color.g, p.color.b);
        this.burstSizeAttr.setX(i, p.size * life);
      } else {
        this.burstSizeAttr.setX(i, 0);
      }
    }
    this.burstPosAttr.needsUpdate = true;
    this.burstColAttr.needsUpdate = true;
    this.burstSizeAttr.needsUpdate = true;
  }

  private rebuildNightLightAnchors(): void {
    const anchors: NightLightAnchor[] = [];
    const camTarget = this.logicalTarget;

    for (const mesh of this.buildingMeshes.values()) {
      const offset = mesh.userData.nightLightOffset as THREE.Vector3 | undefined;
      if (!offset) continue;

      const worldOffset = offset
        .clone()
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), mesh.rotation.y);
      const worldPos = mesh.position.clone().add(worldOffset);
      const priority = (mesh.userData.nightLightPriority as number) || 1;
      const color = (mesh.userData.nightLightColor as number) || 0xffa042;

      anchors.push({
        worldPos,
        color,
        priority,
        flicker: priority >= 2
      });
    }

    anchors.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.worldPos.distanceToSquared(camTarget) - b.worldPos.distanceToSquared(camTarget);
    });

    this.activeLightAnchors = anchors.slice(0, MAX_NIGHT_POINT_LIGHTS);
    this.updateNightPointLights(this.clock.elapsedTime);
  }

  private updateNightPointLights(elapsed: number): void {
    const glow = THREE.MathUtils.smoothstep(this.currentGlow, 0.15, 0.9);

    for (let i = 0; i < MAX_NIGHT_POINT_LIGHTS; i++) {
      const light = this.nightPointLights[i];
      const anchor = this.activeLightAnchors[i];

      if (!anchor || glow <= 0.01) {
        light.visible = false;
        light.intensity = 0;
        continue;
      }

      light.visible = true;
      light.position.copy(anchor.worldPos);
      light.color.setHex(anchor.color);

      // Orbs and portals breathe slowly instead of flickering like fire.
      const breathe = anchor.flicker ? 0.85 + Math.sin(elapsed * 0.9 + i * 2.3) * 0.15 : 1.0;
      light.intensity = glow * 1.9 * breathe;
    }
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  public controlPrisma(action: PrismaAction): void {
    this.prisma.control(action);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.prisma.handleKey(e)) return;
    const key = e.key.toLowerCase();
    if (this.walk) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (key === 'escape') {
        this.endWalk();
        e.preventDefault();
      } else if (key === ' ') {
        if (!e.repeat) this.walkJump();
        e.preventDefault();
      } else if (key === 'e') {
        if (!e.repeat) this.toggleRide();
        e.preventDefault();
      } else if (key === 'v') {
        if (!e.repeat) this.toggleThirdPerson();
        e.preventDefault();
      } else if (KEYBOARD_PAN_KEYS.has(key) || key.startsWith('arrow') || key === 'shift') {
        this.panKeys.add(key);
        e.preventDefault();
      }
      return;
    }
    const focused = document.activeElement;
    if (KEYBOARD_PAN_KEYS.has(key)) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
          focused instanceof HTMLTextAreaElement ||
          (focused instanceof HTMLInputElement && focused.type !== 'range') ||
          (focused instanceof HTMLElement && focused.isContentEditable)) return;
      if (!e.repeat) this.panKeys.add(key);
      e.preventDefault();
      return;
    }
    if (key !== 'r' && key !== 'q' && key !== 'e' && key !== 'escape') return;
    if (focused instanceof HTMLInputElement) focused.blur();
    if (key === 'r') {
      this.rotatePreview();
    } else if (key === 'q') {
      this.rotateCameraStep(-1);
    } else if (key === 'e') {
      this.rotateCameraStep(1);
    } else {
      if (this.draggingBuilding) {
        this.cancelBuildingDrag();
      }
      if (this.dreamers.hasSelection()) this.clearDreamerSelection();
      this.setActiveTool(null);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.panKeys.delete(e.key.toLowerCase());
  };

  private clearPanKeys = (): void => {
    this.finishStroke();
    this.panKeys.clear();
    this.walk?.stick.set(0, 0);
  };

  private onVisibilityChange = (): void => {
    this.clearPanKeys();
    this.prisma.resetTrails();
    this.perfSampleStart = null;
    this.perfFrameCount = 0;
  };

  private panCamera(dt: number): boolean {
    const forward = Number(this.panKeys.has('w')) - Number(this.panKeys.has('s'));
    const right = Number(this.panKeys.has('d')) - Number(this.panKeys.has('a'));
    if (!forward && !right) return false;

    const target = this.controls.target;
    const heading = this.panForward.subVectors(target, this.camera.position);
    heading.y = 0;
    heading.normalize();
    const distance = KEYBOARD_PAN_SPEED * dt / (this.camera.zoom * Math.hypot(forward, right));
    const x = THREE.MathUtils.clamp(target.x + (forward * heading.x - right * heading.z) * distance, -22, 22);
    const z = THREE.MathUtils.clamp(target.z + (forward * heading.z + right * heading.x) * distance, -22, 22);
    this.camera.position.x += x - target.x;
    this.camera.position.z += z - target.z;
    const moved = x !== target.x || z !== target.z;
    target.x = x;
    target.z = z;
    return moved;
  }

  private updatePointerNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.screenPointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.screenPointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    wavePointerNdc(this.screenPointer, this.gradeUniforms, this.pointerNdc);
    this.hasPointer = true;
  }

  private refreshWavePointer(): boolean {
    if (!this.hasPointer) return false;
    if (!this.gradeUniforms.uWavePixels.value && this.pointerNdc.equals(this.screenPointer)) return false;
    wavePointerNdc(this.screenPointer, this.gradeUniforms, this.wavePointer);
    // Refresh a stationary preview only after half a pixel of movement.
    const texel = this.gradeUniforms.uTexel.value;
    if (this.gradeUniforms.uWavePixels.value &&
        Math.abs(this.wavePointer.x - this.pointerNdc.x) < texel.x &&
        Math.abs(this.wavePointer.y - this.pointerNdc.y) < texel.y) return false;
    this.pointerNdc.copy(this.wavePointer);
    return true;
  }

  private raycastWorldPlane(planeY: number): THREE.Vector3 | null {
    if (!this.hasPointer) return null;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, hit);
  }

  /**
   * Finds a placed building either via direct 3D mesh raycast (so tall spires/arches/doors
   * are clickable anywhere on their silhouette!) or ground tile fallback.
   */
  private pickPlacedBuildingUnderCursor(): PlacedBuilding | undefined {
    if (!this.hasPointer) return undefined;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const hits = this.raycaster.intersectObjects(this.buildingsGroup.children, true);
    if (hits.length > 0) {
      let node: THREE.Object3D | null = hits[0].object;
      while (node && node.parent !== this.buildingsGroup) {
        node = node.parent;
      }
      if (node) {
        for (const [id, group] of this.buildingMeshes.entries()) {
          if (group === node) {
            return this.world.getData().buildings.find((b) => b.id === id);
          }
        }
      }
    }

    const groundHit = this.raycastGround();
    if (groundHit) {
      const gx = Math.floor(groundHit.x + HALF_GRID);
      const gz = Math.floor(groundHit.z + HALF_GRID);
      return this.world.getBuildingAt(gx, gz);
    }
    return undefined;
  }

  private updateDraggingState(): void {
    if (!this.draggingBuilding) return;
    const drag = this.draggingBuilding;
    const def = getBuildingDefinition(drag.type);
    if (!def) return;

    const hit = this.raycastGround();
    if (!hit) return;

    const fp = getEffectiveFootprint(def, drag.targetRotation);
    const gx = Math.round(hit.x - drag.grabOffsetX + HALF_GRID - fp.w * 0.5);
    const gz = Math.round(hit.z - drag.grabOffsetZ + HALF_GRID - fp.d * 0.5);
    const planeY = this.baseYFor(def, gx, gz);

    if (gx !== drag.origGridX || gz !== drag.origGridZ) {
      drag.hasMoved = true;
    }

    const check = this.world.canMoveBuilding(drag.id, gx, gz, drag.targetRotation);
    const displayRot = check.suggestedRotation ?? drag.targetRotation;
    const displayFp = getEffectiveFootprint(def, displayRot);

    drag.targetGridX = gx;
    drag.targetGridZ = gz;
    drag.valid = check.valid;

    const center = gridToWorldCenter(gx, gz, displayFp.w, displayFp.d);
    const liveMesh = this.buildingMeshes.get(drag.id);
    if (liveMesh) {
      liveMesh.position.set(center.x, planeY + 0.06, center.z);
      liveMesh.rotation.y = -displayRot * (Math.PI * 0.5);
    }

    const bHeight = this.buildingHeights.get(drag.id) ?? 0.9;
    this.setDashedSelectionBox(
      center.x,
      planeY,
      center.z,
      displayFp.w,
      bHeight,
      displayFp.d,
      check.valid ? 0x86efac : 0xfca5a5,
      check.valid ? 0x4ade80 : 0xf87171,
      0.28
    );

    this.terrainUniforms.uHoverPos.value.set(center.x, center.z);
    this.terrainUniforms.uHoverActive.value = 1.0;

    const bObj = this.world.getData().buildings.find((b) => b.id === drag.id);
    if (bObj) {
      this.emitBuildingTooltip(
        bObj,
        center.x,
        planeY,
        center.z,
        displayFp.w,
        displayFp.d,
        check.valid
          ? 'Loslassen zum Platzieren · [R] Drehen'
          : check.reason || 'Hier blockiert'
      );
    }
  }

  private cancelBuildingDrag(): void {
    if (!this.draggingBuilding) return;
    const drag = this.draggingBuilding;
    const def = getBuildingDefinition(drag.type);
    const liveMesh = this.buildingMeshes.get(drag.id);
    if (def && liveMesh) {
      const fp = getEffectiveFootprint(def, drag.origRotation);
      const center = gridToWorldCenter(drag.origGridX, drag.origGridZ, fp.w, fp.d);
      const planeY = this.baseYFor(def, drag.origGridX, drag.origGridZ);
      liveMesh.position.set(center.x, planeY, center.z);
      liveMesh.rotation.y = -drag.origRotation * (Math.PI * 0.5);
    }
    this.draggingBuilding = null;
    this.controls.enabled = true;
    this.renderer.domElement.style.cursor = 'default';
    this.updateHoverAndPreview();
  }

  private finishStroke = (event?: PointerEvent): void => {
    const stroke = this.stroke;
    if (!stroke || (event && stroke.pointerId !== event.pointerId)) return;
    this.stroke = null;
    this.controls.enabled = true;
    const canvas = this.renderer.domElement;
    if (canvas.hasPointerCapture(stroke.pointerId)) canvas.releasePointerCapture(stroke.pointerId);
  };

  private paintToPointer(): void {
    const stroke = this.stroke;
    if (!stroke) return;
    // A wave passing under a stationary brush must not paint another cell on release.
    if (stroke.last && stroke.last.screenX === this.screenPointer.x && stroke.last.screenY === this.screenPointer.y) return;
    const hit = this.raycastGround();
    if (!hit) return;
    if (!stroke.last && isSlideTrack(stroke.tool)) {
      const start = this.pickPlacedBuildingUnderCursor();
      if (start && isSlideModule(start.type)) {
        const inlet = slideInlet(start);
        const center = gridToWorldCenter(inlet.x, inlet.z);
        stroke.slideOffset = { x: center.x - hit.x, z: center.z - hit.z };
      }
    }
    const end: BrushPoint = {
      x: hit.x + HALF_GRID + (stroke.slideOffset?.x ?? 0),
      z: hit.z + HALF_GRID + (stroke.slideOffset?.z ?? 0),
      screenX: this.screenPointer.x, screenY: this.screenPointer.y
    };
    const cells = crossedTiles(stroke.last ?? end, end).filter(({ gx, gz }) => {
      const index = cellIndex(gx, gz);
      if (stroke.visited.has(index)) return false;
      stroke.visited.add(index);
      return true;
    });
    stroke.last = end;
    if (!cells.length) return;
    const painted = this.world.paintTiles(stroke.tool, cells, this.previewRotation, !stroke.recorded, stroke.pathOnly);
    if (!painted.length) return;
    const continued = stroke.recorded;
    stroke.recorded = true;
    const canal = stroke.tool === 'dig_canal';
    for (const { gx, gz } of painted) {
      const c = gridToWorldCenter(gx, gz);
      const lvl = this.world.getLevelAt(gx, gz);
      this.spawnBurst(c.x, canal ? lvl * TERRACE_STEP + 0.05 : terraceTopY(lvl), c.z, 0.65, canal ? 'water' : 'petal');
    }
    const terrace = stroke.tool === 'raise_terrace' || stroke.tool === 'lower_terrace';
    this.callbacks.onActionSound?.(
      canal ? 'canal' : stroke.tool === 'demolish' ? 'demolish' : terrace ? 'upgrade' : 'build',
      { buildingType: stroke.tool, brush: { count: painted.length, continued } }
    );
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.walk) return;
    if (this.stroke && this.stroke.pointerId !== e.pointerId) return;
    this.updatePointerNdc(e);
    if (this.holdGrab && this.pointerDistance(e) > HOLD_MOVE_TOLERANCE) {
      this.cancelHoldGrab();
      this.pendingSelectId = null;
    }

    if (this.draggingBuilding) {
      if (!this.draggingBuilding.hasMoved && this.pointerDistance(e) < 5) return;
      this.draggingBuilding.hasMoved = true;
      this.renderer.domElement.style.cursor = 'grabbing';
      this.updateDraggingState();
      return;
    }

    this.updateHoverAndPreview();

    if (this.stroke) {
      if (e.buttons & 1) this.paintToPointer();
      else this.finishStroke(e);
    }
  };

  private onPointerLeave = (): void => {
    if (this.draggingBuilding) {
      this.cancelBuildingDrag();
    }
    this.hasPointer = false;
    this.ghostRoot.visible = false;
    this.dreamers.hover(null, this.camera, 1, 1);
    if (!this.selectedBuildingId) {
      this.selectionBoxGroup.visible = false;
      this.callbacks.onFloatingTooltip?.({
        visible: false,
        x: 0,
        y: 0,
        title: '',
        subtitle: ''
      });
    }
    this.terrainUniforms.uHoverActive.value = 0.0;
    this.renderer.domElement.style.cursor = 'default';
    this.callbacks.onHoverChange?.({
      visible: false,
      valid: false,
      label: '',
      hint: ''
    });
  };

  private pointerDistance(e: PointerEvent): number {
    return Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.walk) return;
    this.updatePointerNdc(e);
    this.pointerDownPos = { x: e.clientX, y: e.clientY, button: e.button };

    if (this.stroke) return;
    if (e.button === 0 && isBrushTool(this.activeTool)) {
      this.controls.enabled = false;
      this.stroke = { pointerId: e.pointerId, tool: this.activeTool, recorded: false, visited: new Set(), last: null, pathOnly: e.shiftKey };
      this.renderer.domElement.setPointerCapture(e.pointerId);
      this.updateHoverAndPreview();
      this.paintToPointer();
      return;
    }

    // Selection Mode: start Drag-to-Move if pressing Left-Button on an existing building!
    if (e.button === 0 && this.activeTool === null) {
      // A Träumer near the pointer wins over the building behind it
      const { width, height } = this.renderer.domElement.getBoundingClientRect();
      if (this.dreamers.pick(this.pointerNdc, this.camera, width, height)) {
        this.selectedBuildingId = null;
        this.pendingSelectId = null;
        this.emitDreamerInfo();
        return;
      }
      if (this.dreamers.hasSelection()) {
        this.dreamers.select(null);
        this.emitDreamerInfo();
      }
      // A second finger means pinch or rotate, never a grab
      if (this.holdGrab || !e.isPrimary) {
        this.cancelHoldGrab();
        this.pendingSelectId = null;
        return;
      }
      const picked = this.pickPlacedBuildingUnderCursor();
      this.pendingSelectId = picked?.id ?? null;
      if (!picked) return;
      // A selected building (or Shift+click on a shop) is taken at once. Any other building is
      // taken only if the pointer holds still for a moment; moving right away pans the map.
      if (picked.id === this.selectedBuildingId || e.shiftKey) {
        this.startBuildingDrag(picked, false);
      } else {
        this.holdGrab = {
          building: picked,
          timer: window.setTimeout(() => {
            const hold = this.holdGrab;
            this.holdGrab = null;
            if (!hold) return;
            this.pendingSelectId = null;
            this.startBuildingDrag(hold.building, true);
            this.callbacks.onActionSound?.('rotate');
          }, HOLD_TO_GRAB_MS)
        };
      }
    }
  };

  private startBuildingDrag(picked: PlacedBuilding, held: boolean): void {
    const def = getBuildingDefinition(picked.type)!;
    const fp = getEffectiveFootprint(def, picked.rotation);
    const center = gridToWorldCenter(picked.gridX, picked.gridZ, fp.w, fp.d);
    const hit = this.raycastWorldPlane(this.baseYFor(def, picked.gridX, picked.gridZ));
    this.selectedBuildingId = picked.id;
    this.draggingBuilding = {
      id: picked.id,
      type: picked.type,
      origGridX: picked.gridX,
      origGridZ: picked.gridZ,
      origRotation: picked.rotation,
      targetGridX: picked.gridX,
      targetGridZ: picked.gridZ,
      targetRotation: picked.rotation,
      valid: true,
      grabOffsetX: (hit?.x ?? center.x) - center.x,
      grabOffsetZ: (hit?.z ?? center.z) - center.z,
      hasMoved: held,
      held
    };
    this.controls.enabled = false;
    if (held) {
      // Lift it right away so the grab is felt before the pointer moves
      this.renderer.domElement.style.cursor = 'grabbing';
      this.updateDraggingState();
    }
  }

  private cancelHoldGrab(): void {
    if (!this.holdGrab) return;
    window.clearTimeout(this.holdGrab.timer);
    this.holdGrab = null;
  }

  private onPointerUp = (e: PointerEvent): void => {
    if (this.walk) return;
    this.cancelHoldGrab();
    if (this.stroke) {
      if (this.stroke.pointerId === e.pointerId && e.button === 0) {
        this.updatePointerNdc(e);
        this.paintToPointer();
        this.finishStroke(e);
      }
      return;
    }

    if (this.draggingBuilding && e.button === 0) {
      const drag = this.draggingBuilding;
      this.updatePointerNdc(e);
      if (drag.hasMoved || this.pointerDistance(e) >= 5) {
        drag.hasMoved = true;
        this.updateDraggingState();
      }
      this.draggingBuilding = null;
      this.controls.enabled = true;

      const def = getBuildingDefinition(drag.type);
      const liveMesh = this.buildingMeshes.get(drag.id);

      const stayed = drag.held && drag.targetGridX === drag.origGridX && drag.targetGridZ === drag.origGridZ
        && drag.targetRotation === drag.origRotation;
      if (stayed) {
        // Picked up and put back down on the same spot
        if (def && liveMesh) {
          const fp = getEffectiveFootprint(def, drag.origRotation);
          const center = gridToWorldCenter(drag.origGridX, drag.origGridZ, fp.w, fp.d);
          liveMesh.position.set(center.x, this.baseYFor(def, drag.origGridX, drag.origGridZ), center.z);
          liveMesh.rotation.y = -drag.origRotation * (Math.PI * 0.5);
        }
      } else if (drag.hasMoved) {
        const moved = this.world.moveBuilding(
          drag.id,
          drag.targetGridX,
          drag.targetGridZ,
          drag.targetRotation
        );
        if (moved && def) {
          const fp = getEffectiveFootprint(def, moved.rotation);
          const center = gridToWorldCenter(moved.gridX, moved.gridZ, fp.w, fp.d);
          const planeY = this.baseYFor(def, moved.gridX, moved.gridZ);
          this.buildingMeshes.get(drag.id)?.position.set(center.x, planeY, center.z);
          this.spawnBurst(center.x, planeY, center.z, Math.max(fp.w, fp.d) * 0.65, 'petal');
          this.callbacks.onActionSound?.('build', { buildingType: moved.type });
          this.rebuildNightLightAnchors();
        } else {
          // Revert back to original cell cleanly
          if (def && liveMesh) {
            const fp = getEffectiveFootprint(def, drag.origRotation);
            const center = gridToWorldCenter(drag.origGridX, drag.origGridZ, fp.w, fp.d);
            const planeY = this.baseYFor(def, drag.origGridX, drag.origGridZ);
            liveMesh.position.set(center.x, planeY, center.z);
            liveMesh.rotation.y = -drag.origRotation * (Math.PI * 0.5);
          }
          this.callbacks.onActionSound?.('invalid');
        }
      } else {
        const b = this.world.getData().buildings.find(item => item.id === drag.id);
        if (b && this.lastResolver?.contexts.get(b.id)?.showStationClock !== undefined) {
          this.world.toggleStationClock(drag.id, surrealMode());
          this.callbacks.onActionSound?.('rotate');
        } else if (b && e.shiftKey && (topShopFloor(b) >= 0 || def?.supportsVariantCycle)) {
          // Shops change their kind, houses their facade
          if (this.world.cycleVariant(drag.id)) this.callbacks.onActionSound?.('rotate');
        } else if (b && def && def.stackable) {
          // Modules only grow with a building tool; a click on a selected one changes its
          // variant like on other buildings (facade for houses, kind for shops)
          if (this.world.cycleVariant(drag.id)) this.callbacks.onActionSound?.('rotate');
        } else if (b && def && b.level < def.maxLevel) {
          const type = storeyType(b, b.level - 1);
          const variant = type === SHOP_TYPE ? shopVariantAt(b, b.level - 1) : undefined;
          const result = this.world.placeOrUpgradeBuilding(type, b.gridX, b.gridZ, b.rotation, true, variant);
          if (result) this.callbacks.onActionSound?.('upgrade', { buildingType: type });
        } else if (this.world.cycleVariant(drag.id)) {
          this.callbacks.onActionSound?.('rotate');
        }
      }

      this.updateHoverAndPreview();
      return;
    }

    const dist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y
    );
    if (dist > 6) return;

    this.updatePointerNdc(e);

    // Selection mode: a click picks the building under the pointer (or clears the selection)
    if (e.button === 0 && this.activeTool === null) {
      const next = this.pendingSelectId;
      this.pendingSelectId = null;
      if (next !== this.selectedBuildingId) {
        this.selectedBuildingId = next;
        if (next) this.callbacks.onActionSound?.('rotate');
      }
      this.updateHoverAndPreview();
      return;
    }

    this.updateHoverAndPreview();

    if (e.button === 2) {
      this.rotatePreview();
      return;
    }

    if (e.button === 0 && this.activeTool && !isBrushTool(this.activeTool)) {
      this.executeActiveTool();
    }
  };

  private clearGhostChildren(): void {
    while (this.ghostModelHolder.children.length > 0) {
      const child = this.ghostModelHolder.children[0];
      child.traverse(node => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
      this.ghostModelHolder.remove(child);
    }
  }

  private ensureGhostModel(key: string, factory: () => THREE.Object3D): void {
    if (this.cachedGhostKey === key) return;
    this.cachedGhostKey = key;
    this.clearGhostChildren();
    const obj = factory();
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.material = this.ghostMeshMat;
        m.castShadow = false;
        m.receiveShadow = false;
      }
    });
    this.ghostModelHolder.add(obj);
  }

  private setGhostColors(valid: boolean, isUpgrade = false, isWaterTool = false): void {
    if (!valid) {
      this.ghostMeshMat.color.setHex(0xf87171);
      this.ghostMeshMat.emissive.setHex(0x7f1d1d);
      this.ghostRingMat.color.setHex(0xf87171);
    } else if (isUpgrade) {
      this.ghostMeshMat.color.setHex(0xfbbf24);
      this.ghostMeshMat.emissive.setHex(0x78350f);
      this.ghostRingMat.color.setHex(0xfbbf24);
    } else if (isWaterTool) {
      this.ghostMeshMat.color.setHex(0x38bdf8);
      this.ghostMeshMat.emissive.setHex(0x0c4a6e);
      this.ghostRingMat.color.setHex(0x38bdf8);
    } else {
      this.ghostMeshMat.color.setHex(0x4ade80);
      this.ghostMeshMat.emissive.setHex(0x14532d);
      this.ghostRingMat.color.setHex(0x4ade80);
    }
  }

  private updateHoverAndPreview(): void {
    if (this.walk) return;
    // 1. Selection & Drag-to-Move Mode (activeTool === null)
    if (this.activeTool === null) {
      this.ghostRoot.visible = false;
      this.terrainUniforms.uHoverActive.value = 0.0;
      this.callbacks.onHoverChange?.({
        visible: false,
        valid: false,
        label: '',
        hint: ''
      });

      // A Träumer under the pointer takes the hover from the path or building behind it
      const rect = this.renderer.domElement.getBoundingClientRect();
      const dreamer = this.draggingBuilding ? null
        : this.dreamers.hover(this.hasPointer ? this.pointerNdc : null, this.camera, rect.width, rect.height);
      if (dreamer) {
        this.hoveredBuildingId = null;
        this.selectionBoxGroup.visible = false;
        this.renderer.domElement.style.cursor = 'pointer';
        const screen = this.projectWorldToScreen(dreamer.position.clone().setY(dreamer.position.y + 0.28));
        this.callbacks.onFloatingTooltip?.({
          visible: true,
          x: THREE.MathUtils.clamp(screen.x, 110, Math.max(120, this.container.clientWidth - 110)),
          y: THREE.MathUtils.clamp(screen.y - 8, 110, Math.max(120, this.container.clientHeight - 20)),
          title: dreamer.name,
          subtitle: `${dreamer.activity} • Klick: ansehen`
        });
        return;
      }

      const hoveredBld = this.hasPointer ? this.pickPlacedBuildingUnderCursor() : undefined;
      this.hoveredBuildingId = hoveredBld?.id ?? null;
      this.renderer.domElement.style.cursor = !hoveredBld ? 'default'
        : hoveredBld.id === this.selectedBuildingId ? 'grab' : 'pointer';

      const targetBld =
        hoveredBld ??
        (this.selectedBuildingId
          ? this.world.getData().buildings.find((b) => b.id === this.selectedBuildingId)
          : undefined);

      if (targetBld) {
        const def = getBuildingDefinition(targetBld.type);
        if (def) {
          const fp = getEffectiveFootprint(def, targetBld.rotation);
          const center = gridToWorldCenter(targetBld.gridX, targetBld.gridZ, fp.w, fp.d);
          const planeY = this.baseYFor(def, targetBld.gridX, targetBld.gridZ);
          const bHeight = this.buildingHeights.get(targetBld.id) ?? 0.9;

          this.setDashedSelectionBox(
            center.x,
            planeY,
            center.z,
            fp.w,
            bHeight,
            fp.d,
            0xfff8eb,
            0xfff4d6,
            0.18
          );
          this.emitBuildingTooltip(targetBld, center.x, planeY, center.z, fp.w, fp.d);
          return;
        }
      }

      this.selectionBoxGroup.visible = false;
      this.callbacks.onFloatingTooltip?.({
        visible: false,
        x: 0,
        y: 0,
        title: '',
        subtitle: ''
      });
      return;
    }

    // Build / Canal / Demolish Mode
    this.renderer.domElement.style.cursor = 'crosshair';
    this.callbacks.onFloatingTooltip?.({
      visible: false,
      x: 0,
      y: 0,
      title: '',
      subtitle: ''
    });

    if (!this.hasPointer) {
      this.ghostRoot.visible = false;
      this.selectionBoxGroup.visible = false;
      this.terrainUniforms.uHoverActive.value = 0.0;
      this.callbacks.onHoverChange?.({
        visible: false,
        valid: false,
        label: '',
        hint: ''
      });
      return;
    }

    const cursorHit = this.raycastGround();
    if (cursorHit) {
      this.terrainUniforms.uHoverPos.value.set(cursorHit.x, cursorHit.z);
      this.terrainUniforms.uHoverActive.value = 1.0;
    }

    if (this.activeTool === 'dig_canal') {
      if (!cursorHit) {
        this.ghostRoot.visible = false;
        this.selectionBoxGroup.visible = false;
        return;
      }
      const gx = Math.floor(cursorHit.x + HALF_GRID);
      const gz = Math.floor(cursorHit.z + HALF_GRID);
      this.hoveredGrid = { gx, gz };

      if (!isInsideGrid(gx, gz)) {
        this.ghostRoot.visible = false;
        this.selectionBoxGroup.visible = false;
        return;
      }

      const valid = this.world.canDigCanal(gx, gz);
      const center = gridToWorldCenter(gx, gz, 1, 1);
      this.ensureGhostModel('tool_canal', () => {
        const ring = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.1, 0.84));
        ring.position.y = 0.05;
        return ring;
      });

      this.setGhostColors(valid, false, true);
      this.ghostPadMesh.scale.set(0.96, 1, 0.96);
      const tileY = terraceTopY(this.world.getLevelAt(gx, gz));
      this.ghostRoot.position.set(center.x, tileY, center.z);
      this.ghostModelHolder.rotation.y = 0;
      this.ghostRoot.visible = true;
      this.setDashedSelectionBox(
        center.x,
        tileY,
        center.z,
        1,
        0.35,
        1,
        valid ? 0xbae6fd : 0xfca5a5,
        valid ? 0x38bdf8 : 0xf87171,
        0.15
      );

      this.callbacks.onHoverChange?.({
        visible: true,
        valid,
        label: 'Wasserlauf graben',
        hint: valid
          ? 'Klicken oder ziehen, um einen stillen Wasserlauf zu graben'
          : 'Nur auf freier, trockener Wiese möglich – auf Terrassen stürzt das Wasser an den Kanten hinab'
      });
      return;
    }

    if (this.activeTool === 'raise_terrace' || this.activeTool === 'lower_terrace') {
      if (!cursorHit) {
        this.ghostRoot.visible = false;
        this.selectionBoxGroup.visible = false;
        return;
      }
      const gx = Math.floor(cursorHit.x + HALF_GRID);
      const gz = Math.floor(cursorHit.z + HALF_GRID);
      this.hoveredGrid = { gx, gz };
      if (!isInsideGrid(gx, gz)) {
        this.ghostRoot.visible = false;
        this.selectionBoxGroup.visible = false;
        return;
      }
      const raise = this.activeTool === 'raise_terrace';
      const valid = this.world.canShapeTerrace(gx, gz, raise ? 1 : -1);
      const level = this.world.getLevelAt(gx, gz);
      const center = gridToWorldCenter(gx, gz, 1, 1);
      this.ensureGhostModel('tool_canal', () => {
        const ring = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.1, 0.84));
        ring.position.y = 0.05;
        return ring;
      });
      this.setGhostColors(valid, false, true);
      this.ghostPadMesh.scale.set(0.96, 1, 0.96);
      const tileY = terraceTopY(level);
      this.ghostRoot.position.set(center.x, tileY, center.z);
      this.ghostModelHolder.rotation.y = 0;
      this.ghostRoot.visible = true;
      this.setDashedSelectionBox(
        center.x,
        raise ? tileY : terraceTopY(Math.max(0, level - 1)),
        center.z,
        1,
        TERRACE_STEP,
        1,
        valid ? 0xe9d5ff : 0xfca5a5,
        valid ? 0xc084fc : 0xf87171,
        0.15
      );
      this.callbacks.onHoverChange?.({
        visible: true,
        valid,
        label: raise ? 'Terrasse anheben' : 'Terrasse absenken',
        hint: valid
          ? `Ebene ${level} → ${level + (raise ? 1 : -1)} · klicken oder ziehen`
          : raise
            ? (level >= MAX_TERRACE_LEVEL ? 'Höchste Ebene erreicht' : 'Nur auf freier, trockener Wiese möglich')
            : (level === 0 ? 'Schon auf der untersten Ebene' : 'Erst das Bauwerk entfernen')
      });
      return;
    }

    if (this.activeTool === 'demolish') {
      const hit = this.raycastGround();
      if (!hit) {
        this.ghostRoot.visible = false;
        this.selectionBoxGroup.visible = false;
        return;
      }
      const gx = Math.floor(hit.x + HALF_GRID);
      const gz = Math.floor(hit.z + HALF_GRID);
      this.hoveredGrid = { gx, gz };

      if (!isInsideGrid(gx, gz)) {
        this.ghostRoot.visible = false;
        this.selectionBoxGroup.visible = false;
        return;
      }

      const targetBld = this.world.getBuildingAt(gx, gz);
      const canDemo = this.world.canDemolish(gx, gz);
      this.ghostRoot.visible = false;

      if (targetBld) {
        const def = getBuildingDefinition(targetBld.type);
        const fp = def ? getEffectiveFootprint(def, targetBld.rotation) : { w: 1, d: 1 };
        const center = gridToWorldCenter(targetBld.gridX, targetBld.gridZ, fp.w, fp.d);
        const h = this.buildingHeights.get(targetBld.id) ?? 0.9;
        const topStorey = Boolean(def?.stackable && targetBld.level > 1);
        const base = def ? this.baseYFor(def, targetBld.gridX, targetBld.gridZ) : DRY_LAND_HEIGHT;
        this.setDashedSelectionBox(
          center.x,
          topStorey ? base + (targetBld.level - 1) * TERRACE_STEP : base,
          center.z,
          fp.w,
          topStorey ? TERRACE_STEP + 0.1 : h,
          fp.d,
          0xfca5a5,
          0xf87171,
          0.26
        );
      } else {
        const center = gridToWorldCenter(gx, gz, 1, 1);
        this.setDashedSelectionBox(
          center.x,
          0.02,
          center.z,
          1,
          0.35,
          1,
          canDemo ? 0xfde047 : 0x9ca3af,
          canDemo ? 0xfbbf24 : 0x9ca3af,
          0.2
        );
      }

      this.callbacks.onHoverChange?.({
        visible: true,
        valid: canDemo,
        label: 'Abriss / Zuschütten',
        hint: targetBld
          ? (getBuildingDefinition(targetBld.type)?.stackable && targetBld.level > 1
            ? `Oberstes Geschoss abtragen (${targetBld.level} → ${targetBld.level - 1})`
            : isRailCrossing(targetBld)
            ? 'Bahnübergang: Klick nimmt das Gleis weg, Umschalt + Klick den Weg'
            : 'Klicken oder ziehen, um Bauwerke abzutragen')
          : canDemo
          ? 'Klicken, um den Wasserlauf wieder mit Wiese zu füllen'
          : 'Kein Bauwerk oder gegrabener Wasserlauf auf dieser Kachel'
      });
      return;
    }

    const def = getBuildingDefinition(this.activeTool);
    if (!def) {
      this.ghostRoot.visible = false;
      this.selectionBoxGroup.visible = false;
      return;
    }

    const hit = this.raycastGround();
    if (!hit) {
      this.ghostRoot.visible = false;
      this.selectionBoxGroup.visible = false;
      return;
    }

    const fp = getEffectiveFootprint(def, this.previewRotation);
    const design = this.designFor(def.id);
    const toolLabel = def.id === SHOP_TYPE ? shopVariantLabel(this.shopVariant)
      : def.designs?.find(d => d.id === design)?.label ?? def.label;
    const variantKey = def.id === SHOP_TYPE ? this.shopVariant : design ?? '';
    const slideTool = isSlideTrack(def.id);
    const picked = def.stackable || (slideTool && !this.stroke) ? this.pickPlacedBuildingUnderCursor() : undefined;
    const targetModule = picked && (slideTool ? isSlideTrack(picked.type) : getBuildingDefinition(picked.type)?.stackable)
      ? picked : undefined;
    const slideOffset = this.stroke?.slideOffset;
    const gx = targetModule?.gridX ?? Math.round(hit.x + HALF_GRID + (slideOffset?.x ?? 0) - fp.w * 0.5);
    const gz = targetModule?.gridZ ?? Math.round(hit.z + HALF_GRID + (slideOffset?.z ?? 0) - fp.d * 0.5);
    let planeY = this.baseYFor(def, gx, gz);
    this.hoveredGrid = { gx, gz };

    const check = this.world.validatePlacement(def.id, gx, gz, this.previewRotation);

    const hoveredType = def.id === 'dream_path' ? this.world.getBuildingAt(gx, gz)?.type : undefined;
    if (hoveredType && isParkGateType(hoveredType)) {
      this.ghostRoot.visible = false;
      this.selectionBoxGroup.visible = false;
      this.callbacks.onHoverChange?.({
        visible: true, valid: true, label: getBuildingDefinition(hoveredType)!.label,
        hint: 'Der gepflasterte Durchgang verbindet die Wege vor und hinter dem Tor'
      });
      return;
    }

    if (check.replaceBuildingId) {
      const target = this.world.getBuildingAt(gx, gz)!;
      const ctx = this.lastResolver?.contexts.get(target.id);
      const center = gridToWorldCenter(gx, gz);
      this.ensureGhostModel(`${def.id}_replace_${target.id}_${JSON.stringify(ctx)}`, () =>
        meshBuilder(def, target.design)(target.seed, 1, ctx));
      this.setGhostColors(true, true);
      this.ghostPadMesh.scale.set(0.98, 1, 0.98);
      this.ghostRoot.position.set(center.x, planeY, center.z);
      this.ghostModelHolder.rotation.y = -target.rotation * Math.PI / 2;
      this.ghostRoot.visible = true;
      this.setDashedSelectionBox(center.x, planeY, center.z, 1, Math.max(def.previewHeight ?? 0.6,
        (ctx?.slideRoute?.height ?? 0) + 0.35), 1, 0xfde047, 0xfbbf24, 0.14);
      this.callbacks.onHoverChange?.({
        visible: true, valid: true, isUpgrade: true, label: def.label, hint: 'Abschnitt übermalen, um die Bauform zu wechseln'
      });
      return;
    }

    if (check.upgradeBuildingId) {
      const target = this.world
        .getData()
        .buildings.find((b) => b.id === check.upgradeBuildingId);
      if (target) {
        const targetFp = getEffectiveFootprint(def, target.rotation);
        const center = gridToWorldCenter(target.gridX, target.gridZ, targetFp.w, targetFp.d);
        const nextLevel = Math.min(def.maxLevel, target.level + 1);
        planeY = this.baseYFor(def, target.gridX, target.gridZ);
        if (def.stackable) planeY += target.level * TERRACE_STEP;
        const ghostLevel = def.stackable ? 1 : nextLevel;
        this.ensureGhostModel(`${def.id}_lv${ghostLevel}_${target.seed}_${variantKey}`,
          () => this.buildToolPreview(def, target.seed, ghostLevel, def.stackable));
        this.setGhostColors(true, true);
        this.ghostPadMesh.scale.set(targetFp.w * 1.02, 1, targetFp.d * 1.02);
        this.ghostRoot.position.set(center.x, planeY, center.z);
        this.ghostModelHolder.rotation.y = -target.rotation * (Math.PI * 0.5);
        this.ghostRoot.visible = true;

        this.setDashedSelectionBox(
          center.x,
          planeY,
          center.z,
          targetFp.w,
          def.stackable ? TERRACE_STEP + 0.1 : 2.35,
          targetFp.d,
          0xfde047,
          0xfbbf24,
          0.22
        );

        this.callbacks.onHoverChange?.({
          visible: true,
          valid: true,
          isUpgrade: true,
          label: def.stackable ? `${toolLabel} · Geschoss ${nextLevel}/${def.maxLevel}`
            : `${def.label} ausbauen (Stufe ${nextLevel}/${def.maxLevel})`,
          hint: def.stackable ? 'Klicken, um dieses Modul oben aufzusetzen' : 'Klicken, um höher in den Traum zu wachsen'
        });
        return;
      }
    }

    const displayRot = check.suggestedRotation ?? this.previewRotation;
    const displayFp = getEffectiveFootprint(def, displayRot);
    const center = gridToWorldCenter(gx, gz, displayFp.w, displayFp.d);

    this.ensureGhostModel(`${def.id}_lv1_${variantKey}`,
        () => this.buildToolPreview(def, def.variantCount ? 0 : 777, 1));
    this.setGhostColors(check.valid, false);
    this.ghostPadMesh.scale.set(displayFp.w * 0.98, 1, displayFp.d * 0.98);
    this.ghostRoot.position.set(center.x, planeY, center.z);
    this.ghostModelHolder.rotation.y = -displayRot * (Math.PI * 0.5);
    this.ghostRoot.visible = true;

    const previewHeight = def.previewHeight ?? 1.05;

    this.setDashedSelectionBox(
      center.x,
      planeY,
      center.z,
      displayFp.w,
      previewHeight,
      displayFp.d,
      check.valid ? 0xfff8eb : 0xfca5a5,
      check.valid ? 0x4ade80 : 0xf87171,
      0.16
    );

    this.callbacks.onHoverChange?.({
      visible: true,
      valid: check.valid,
      label: toolLabel,
      hint: check.valid
        ? isSlideTrack(this.activeTool) ? 'Die Strecke vom Rutschenturm zum Auslaufbecken ziehen'
          : this.activeTool === COASTER_TRACK ? 'Von der Station aus einen Rundkurs ziehen, der wieder in die Station mündet'
          : this.activeTool === COASTER_LOOP ? 'Auf ein gerades Schienenstück setzen, am besten unten nach einer Abfahrt'
          : this.activeTool === RAIL_TRACK ? 'Gleise ziehen, auch über Terrassenkanten; Bahnhöfe ins Gleis setzen'
          : isBrushTool(this.activeTool) ? 'Klicken oder ziehen zum Platzieren · [R] Drehen'
          : 'Klick: Platzieren · [R] / Rechtsklick: Drehen · [Esc]: Auswahl/Verschieben'
        : check.reason || 'Platzierung hier blockiert'
    });
  }

  private executeActiveTool(): void {
    const { gx, gz } = this.hoveredGrid;
    if (!this.activeTool) return;

    const res = this.world.placeOrUpgradeBuilding(
      this.activeTool,
      gx,
      gz,
      this.previewRotation,
      true,
      this.activeTool === SHOP_TYPE ? this.shopVariant : undefined,
      this.designFor(this.activeTool)
    );

    if (res) {
      const def = getBuildingDefinition(res.building.type);
      const fp = def ? getEffectiveFootprint(def, res.building.rotation) : { w: 1, d: 1 };
      const c = gridToWorldCenter(res.building.gridX, res.building.gridZ, fp.w, fp.d);
      const baseY = def ? this.baseYFor(def, res.building.gridX, res.building.gridZ) + 0.05 : DRY_LAND_HEIGHT;
      this.spawnBurst(
        c.x,
        baseY,
        c.z,
        Math.max(fp.w, fp.d) * 0.72,
        res.action === 'upgraded' ? 'gold' : 'petal'
      );
      this.callbacks.onActionSound?.(res.action === 'upgraded' ? 'upgrade' : 'build',
        { buildingType: storeyType(res.building, res.building.level - 1) });
    } else {
      this.callbacks.onActionSound?.('invalid');
    }
  }

  private rebuildTerrain(): void {
    this.indirectLight.dirty = true;
    this.waterLight.dirty = true;
    this.shadowStale = true;
    const data = this.world.getData();
    const preset = this.world.getPreset();
    updateWaterFlow(this.waterUniforms.uFlowMap.value, data.levelMask, data.waterMask, preset);
    updateTerrainAndMoisture(
      this.terrainMesh.geometry,
      this.moistureTexture,
      this.moistureBuffer,
      baseWaterMask(data.levelMask, data.waterMask),
      data.buildings,
      preset
    );
    this.reflection.updateBounds(this.moistureBuffer, this.moistureTexture.image.width, TERRAIN_SPAN);
    if (this.terrainPreset !== preset) {
      this.terrainPreset = preset;
      this.mistPass.setLandscape(preset);
      this.disposeIslandRim();
      this.terrainUniforms.uVolcano.value.set(preset === 'lakes' || preset === 'custom' ? 1000 : VOLCANO.x, VOLCANO.z, VOLCANO.radius);
      this.islandSkirt = buildIslandSkirt(this.terrainMesh.geometry, this.frameTime, preset);
      this.waterfalls = buildWaterfallSheets(this.frameTime, preset);
      this.scene.add(this.islandSkirt, ...this.waterfalls);
      this.updateReflectionExclusions();
    }
    this.terraceMesh.geometry.dispose();
    this.terraceMesh.geometry = buildTerraceGeometry(data.levelMask, data.waterMask);
    this.raisedWaterMesh.geometry.dispose();
    this.raisedWaterMesh.geometry = buildRaisedWaterGeometry(data.levelMask, data.waterMask);
    const falls = buildTerraceFalls(data.levelMask, data.waterMask);
    for (const [obj, geo] of [[this.fallSheets, falls.sheets], [this.fallFoam, falls.foam], [this.fallSpray, falls.spray]] as const) {
      obj.geometry.dispose();
      obj.geometry = geo;
    }
    this.ambient.rebuildSpecks(data.waterMask, (x, z) => this.groundAt(x, z));
    this.mistSurfaceDirty = true;
    this.mistDetailsDirty = true;
  }

  private updateMistSurface(): void {
    const data = this.world.getData();
    const preset = this.world.getPreset();
    this.mistPass.updateSurface((x, z) => {
      const gx = Math.floor(x + HALF_GRID), gz = Math.floor(z + HALF_GRID);
      if (isInsideGrid(gx, gz)) {
        const index = cellIndex(gx, gz);
        if (data.waterMask[index]) return [waterSurfaceY(data.levelMask[index]), true];
      } else if (isNaturalWaterAt(x, z, preset)) {
        return [0, true];
      }
      return [this.groundAt(x, z), false];
    });
    this.mistSurfaceDirty = false;
  }

  private disposeIslandRim(): void {
    const meshes = this.islandSkirt ? [this.islandSkirt, ...this.waterfalls] : this.waterfalls;
    const materials = new Set<THREE.Material>();
    for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
    }
    for (const material of materials) material.dispose();
  }

  /** Height of whatever the ground is at (x, z): meadow, stream bed or terrace top. */
  private groundAt(x: number, z: number): number {
    const data = this.world.getData();
    return groundHeightAt(this.terrainMesh.geometry, data.levelMask, data.waterMask, x, z);
  }

  /** Where a building's origin sits: water plane, or the top of its terrace. */
  private baseYFor(def: BuildingDefinition, gx: number, gz: number): number {
    if (def.placementRule === 'water') return this.world.getLevelAt(gx, gz) * TERRACE_STEP;
    return terraceTopY(this.world.getLevelAt(gx, gz));
  }

  /** Cursor on the real ground (terrain, terrace tops and walls, water surface). */
  private raycastGround(): THREE.Vector3 | null {
    if (!this.hasPointer) return null;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects([this.terrainMesh, this.terraceMesh, this.raisedWaterMesh, this.waterMesh], false);
    const hit = hits[0];
    if (!hit) return this.raycastWorldPlane(DRY_LAND_HEIGHT);
    const p = hit.point.clone();
    // A hit on a terrace wall belongs to the raised tile behind it.
    const n = hit.face?.normal;
    if (n && hit.object === this.terraceMesh && Math.abs(n.y) < 0.5) p.addScaledVector(n, -0.02);
    return p;
  }

  private updateReflectionExclusions(): void {
    const list = this.reflectionExcluded;
    list.length = 0;
    list.push(this.skyMesh, this.waterMesh, this.raisedWaterMesh, this.fallSheets, this.fallFoam, this.fallSpray,
      this.ghostRoot, this.selectionBoxGroup, this.burstPoints, this.atmosphere.root, this.ambient.root,
      this.dreamers.root, ...this.waterfalls, ...this.buildingWater);
    if (this.islandSkirt) list.push(this.islandSkirt);
    this.reflection.invalidate();
  }

  private collectAnimatedSceneNodes(): void {
    this.prisma.resetTrails();
    this.mistDetailsDirty = true;
    this.indirectLight.dirty = true;
    this.waterLight.dirty = true;
    this.windCrowns = [];
    this.floatingOrbs = [];
    this.hoverers = [];
    this.rideAnimations = [];
    this.buildingWater.length = 0;
    this.buildingsGroup.traverse((obj) => {
      if (obj.userData.waterSurface) this.buildingWater.push(obj);
      if (obj.userData.isHovering) this.hoverers.push(obj);
      if (obj.userData.isWindCrown) this.windCrowns.push(obj);
      if (obj.userData.isFloatingOrb) this.floatingOrbs.push(obj);
      if (typeof obj.userData.animateRide === 'function') this.rideAnimations.push(obj.userData.animateRide);
    });
    this.updateReflectionExclusions();
  }

  /**
   * Water slides as world-space polylines from the launch deck to the pool:
   * fixed slides bring their own, built ones are pieced together tile by tile
   * from the tower along the route.
   */
  private collectSlideRides(buildings: PlacedBuilding[], resolver: AdjacencyResolver): Map<string, THREE.Vector3[]> {
    const pathOf = (id: string, samples: number): THREE.Vector3[] => {
      const mesh = this.buildingMeshes.get(id);
      if (!mesh) return [];
      let found: { object: THREE.Object3D; curve: THREE.Curve<THREE.Vector3> } | undefined;
      mesh.traverse(node => { found ??= node.userData.slidePath; });
      if (!found) return [];
      // Measure at rest, not mid-spring
      const scale = mesh.scale.clone();
      mesh.scale.set(1, 1, 1);
      mesh.updateMatrixWorld(true);
      const points = found.curve.getSpacedPoints(samples).map(p => found!.object.localToWorld(p));
      mesh.scale.copy(scale);
      mesh.updateMatrixWorld(true);
      return points;
    };
    const rides = new Map<string, THREE.Vector3[]>();
    for (const b of buildings) {
      const route = resolver.contexts.get(b.id)?.slideRoute;
      const order = route?.order;
      if (order) {
        const points = order.flatMap((id, i) => pathOf(id, 8).slice(i ? 1 : 0));
        // Into a swimming pool: on over the edge and down onto the water
        const pool = route?.sink ? this.buildingMeshes.get(route.sink) : undefined;
        const end = points.at(-1);
        if (pool && end) {
          const into = new THREE.Vector3(pool.position.x - end.x, 0, pool.position.z - end.z).multiplyScalar(0.6);
          points.push(end.clone().addScaledVector(into, 0.5).setY(pool.position.y + POOL_WATER_Y + 0.05),
            end.clone().add(into).setY(pool.position.y + POOL_WATER_Y));
        }
        if (points.length > 4) rides.set(b.id, points);
      } else if (b.type === 'park_spiral_slide' || b.type === 'park_wave_slides') {
        const points = pathOf(b.id, 40);
        if (points.length) rides.set(b.id, points);
      }
    }
    return rides;
  }

  private syncObjects(opts: {
    addedBuildingIds?: string[];
    upgradedBuildingIds?: string[];
    cycledBuildingId?: string;
  }): void {
    this.shadowStale = true; // build, demolish, undo, upgrade, move: anything that changes a caster
    const data = this.world.getData();
    const addedBldSet = new Set(opts.addedBuildingIds ?? []);
    const upgradedBldSet = new Set(opts.upgradedBuildingIds ?? []);

    const resolver = new AdjacencyResolver(data);
    this.lastResolver = resolver;
    for (const [id, mesh] of this.buildingMeshes) {
      if (!resolver.contexts.has(id)) this.removeBuildingMesh(id, mesh);
    }
    const bbox = new THREE.Box3();
    for (const b of data.buildings) {
      const ctx = resolver.contexts.get(b.id)!;
      const key = JSON.stringify([b.type, b.gridX, b.gridZ, this.world.getLevelAt(b.gridX, b.gridZ),
        b.level, b.storeys, b.shopVariants, b.seed, b.design, ctx, surrealMode()]);
      if (key === this.renderKeys.get(b.id)) continue;
      const old = this.buildingMeshes.get(b.id);
      if (old) this.removeBuildingMesh(b.id, old);
      const mesh = this.instantiateBuildingMesh(b, ctx);
      if (!mesh) continue;
      this.renderKeys.set(b.id, key);
      bbox.setFromObject(mesh);
      this.buildingHeights.set(b.id, Math.max(0.45, bbox.max.y - mesh.position.y + 0.1));
      this.buildingsGroup.add(mesh);
      this.buildingMeshes.set(b.id, mesh);
      if (opts.cycledBuildingId === b.id) this.triggerSpring(mesh, 1, 0.27, 0.20);
      else if (addedBldSet.has(b.id) || upgradedBldSet.has(b.id)) this.triggerSpring(mesh, 1, 0.42);
    }

    updateContactShade(this.moistureTexture, this.moistureBuffer, data.buildings);
    this.propManager.rebuild(data, resolver.occupancy, (x, z) => this.groundAt(x, z), this.world.getPreset());
    this.buildingBatches.sync(this.buildingsGroup);
    this.collectAnimatedSceneNodes();
    this.rebuildNightLightAnchors();
    this.refreshAmbientEmitters();
    // Chairs, benches and ride seats the Träumer can use
    const seats = new Map<string, SeatAnchor[]>();
    for (const [id, mesh] of this.buildingMeshes) {
      mesh.traverse(node => {
        const list = node.userData.seats as SeatAnchor[] | undefined;
        if (list) seats.set(id, [...(seats.get(id) ?? []), ...list]);
      });
    }
    this.dreamers.setSeats(seats);
    const railLines: RailLine[] = [];
    for (const mesh of this.buildingMeshes.values()) {
      mesh.traverse(node => {
        if (node.userData.railLine) railLines.push(node.userData.railLine as RailLine);
      });
    }
    this.dreamers.setRails(railLines);
    this.dreamers.setSlides(this.collectSlideRides(data.buildings, resolver));
    this.dreamers.rebuild(data, resolver.stationPaths, b => {
      const def = getBuildingDefinition(b.type);
      const shopFloor = topShopFloor(b);
      const shop = shopFloor >= 0 ? shopVariantLabel(shopVariantAt(b, 0)) : '';
      const ensemble = resolver.contexts.get(b.id)?.ensemble?.label;
      return {
        place: shop || def?.label || b.type,
        home: shop ? `Wohnung über dem Laden (${shop})` : ensemble ?? def?.label ?? 'Wohnmodul'
      };
    });
  }

  /** Blossom trees shed petals, filled pools release soap bubbles. */
  private refreshAmbientEmitters(): void {
    const trees: THREE.Vector4[] = [];
    const pools: THREE.Vector3[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (const mesh of this.buildingMeshes.values()) {
      const petal = mesh.userData.petalEmitter as THREE.Vector3 | undefined;
      const bubble = mesh.userData.bubbleEmitter as THREE.Vector3 | undefined;
      if (petal) {
        const p = petal.clone().applyAxisAngle(up, mesh.rotation.y).add(mesh.position);
        trees.push(new THREE.Vector4(p.x, p.y, p.z, mesh.position.y));
      }
      if (bubble) pools.push(bubble.clone().applyAxisAngle(up, mesh.rotation.y).add(mesh.position));
    }
    this.ambient.setEmitters(trees, pools);
  }

  private removeBuildingMesh(id: string, mesh: THREE.Group): void {
    this.buildingsGroup.remove(mesh);
    mesh.traverse(obj => { if (obj instanceof THREE.Mesh) obj.geometry.dispose(); });
    this.springAnims = this.springAnims.filter(anim => anim.object !== mesh);
    this.buildingMeshes.delete(id);
    this.buildingHeights.delete(id);
    this.renderKeys.delete(id);
  }

  private instantiateBuildingMesh(b: PlacedBuilding, adjacency: AdjacencyContext): THREE.Group | null {
    const def = getBuildingDefinition(b.type);
    if (!def) return null;

    const fp = getEffectiveFootprint(def, b.rotation);
    const center = gridToWorldCenter(b.gridX, b.gridZ, fp.w, fp.d);
    const group = adjacency.sections ? new THREE.Group() :
      meshBuilder(def, b.design)(b.seed, b.level, adjacency);
    for (const section of adjacency.sections ?? []) {
      const sectionDef = getBuildingDefinition(section.type)!;
      const mesh = sectionDef.buildMesh(b.seed, section.level, section.context);
      mesh.position.y = section.offset * TERRACE_STEP;
      group.add(mesh);
      const light = mesh.userData.nightLightOffset as THREE.Vector3 | undefined;
      if (light && !group.userData.nightLightOffset) {
        group.userData.nightLightOffset = light.clone().add(mesh.position);
        group.userData.nightLightColor = mesh.userData.nightLightColor;
        group.userData.nightLightPriority = mesh.userData.nightLightPriority;
      }
    }

    const baseY = this.baseYFor(def, b.gridX, b.gridZ);
    group.position.set(center.x, baseY, center.z);
    group.rotation.y = -b.rotation * (Math.PI * 0.5);
    preparePrismaBuilding(group, b.type, this.prisma.uniforms);
    return group;
  }

  private triggerSpring(object: THREE.Object3D, baseScale: number, duration: number, strength = 1): void {
    object.scale.set(baseScale * (1 + 0.29 * strength), baseScale * (1 - 0.58 * strength), baseScale * (1 + 0.29 * strength));
    this.springAnims.push({
      object,
      elapsed: 0,
      duration,
      strength,
      baseScale
    });
  }

  private applyAtmosphere(): void {
    const { timeOfDay, windStrength, lunarDay } = this.world.getData().atmosphere;
    const look = moodLook(timeOfDay, this.graphicsOptions.lightBalance, lunarDay);
    this.prisma.setMood(look.palettePosition);
    this.skyUniforms.uSunDir.value.copy(look.sunPosition);
    this.skyUniforms.uMoonDir.value.copy(look.moonPosition);
    this.skyUniforms.uSunColor.value.copy(look.sunColor);
    this.skyUniforms.uNight.value = look.night;
    starRotation(timeOfDay, this.skyUniforms.uStarRot.value);
    this.skyUniforms.uMoonGlow.value = look.moonIllumination * THREE.MathUtils.smoothstep(look.moonPosition.y, -0.03, 0.15);
    // Each night of the lunar month has its own weather: some hazy, a few new moons bring a meteor shower
    const night = Math.floor(lunarDay);
    const nightHash = (k: number) => { const x = Math.sin((night + 1) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    this.skyUniforms.uHalo.value = nightHash(1) > 0.55 ? 1 : 0;
    this.skyUniforms.uShower.value = look.moonIllumination < 0.2 && nightHash(2) > 0.35 ? 1 : 0;
    indirectFx.uLightBalance.value = this.graphicsOptions.lightBalance;

    this.currentGlow = look.glow;
    filmGlowFx.uFilmNight.value = look.night;
    // A moving sun redraws the shadow map only when it has turned a little further
    if (look.moonLit !== this.lightIsMoon || this.activeLightDir.angleTo(look.sunDir) > LIGHT_DIR_STEP) {
      this.activeLightDir.copy(look.sunDir);
      this.lightIsMoon = look.moonLit;
    }

    this.sunLight.color.copy(look.sunColor);
    this.sunLight.intensity = look.sunIntensity;
    this.fillLight.color.copy(look.fillColor);
    this.fillLight.intensity = look.fillIntensity;
    this.hemiLight.color.copy(look.hemiSky);
    this.hemiLight.groundColor.copy(look.hemiGround);
    this.hemiLight.intensity = look.hemiIntensity;
    this.fog.color.copy(look.fogColor);
    this.fogBase = look.fogDensity;
    this.fog.density = look.fogDensity * (this.walk ? 15 : 1);
    this.renderer.toneMappingExposure = look.exposure;

    sharedWindowMaterial.emissiveIntensity = look.glow * 2.6;
    sharedWindowMaterial.color.copy(look.windowColor);
    sharedLampMaterial.emissiveIntensity = ORIGINAL_LAMP_GLOW.base + look.glow * ORIGINAL_LAMP_GLOW.perGlow;
    for (const mat of allOrbMaterials()) {
      mat.emissiveIntensity = (mat.userData.baseEmissive as number ?? ORIGINAL_ORB_EMISSIVE_INTENSITY)
        * (ORIGINAL_ORB_GLOW.base + look.glow * ORIGINAL_ORB_GLOW.perGlow);
    }
    dreamFxUniforms.uGlow.value = look.glow;
    dreamFxUniforms.uMood.value = moodProgress(timeOfDay);
    // Cloud shadows only read where there is a sun to cast them
    cloudFx.uCloudShadow.value = 0.5 * (1 - look.night) * Math.min(1, look.sunIntensity / 2.2);
    indirectFx.uBounceNight.value = look.night;
    shimmerFx.uShimmerSun.value.copy(look.sunDir).normalize();
    shimmerFx.uShimmerLight.value.copy(look.sunColor).lerp(look.mistColor, 0.53)
      .multiplyScalar(1 - 0.60 * look.night);

    this.skyUniforms.uTop.value.copy(look.skyTop);
    this.skyUniforms.uBottom.value.copy(look.skyBottom);
    this.skyUniforms.uGlow.value.copy(look.skyGlow);
    this.skyUniforms.uStars.value = look.stars;

    this.waterUniforms.uSunDir.value.copy(look.sunDir);
    this.waterUniforms.uSunColor.value.copy(look.sunColor);
    this.waterUniforms.uSunIntensity.value = look.sunIntensity;
    this.waterUniforms.uWindStrength.value = windStrength;
    this.waterUniforms.uNightFactor.value = look.night;
    // Warm-hour aqua turns periwinkle in moonlight, well below the bloom threshold.
    const bounce = (0.52 + 0.48 * Math.min(1, look.sunIntensity / 2.4)) * (1 - 0.42 * look.night);
    waterLightFx.uWaterLightTint.value.setRGB(
      0.10 + 0.13 * look.sunColor.r, 0.93 - 0.30 * look.night, 1.0 + 0.16 * look.night
    ).multiplyScalar(bounce);
    // The water mirrors the real sky. Only the moon refuses: its reflection stays
    // in the water by day too, a pale ghost with a few stars around it.
    this.waterUniforms.uMirrorZenith.value.copy(look.skyTop);
    this.waterUniforms.uMirrorHorizon.value.copy(look.skyBottom).lerp(look.skyGlow, 0.35);
    this.waterUniforms.uMirrorStars.value = look.stars;
    this.waterUniforms.uMirrorMoon.value.copy(look.skyGlow).lerp(new THREE.Color(1, 1, 1), 0.5)
      .multiplyScalar((0.45 + 0.55 * look.night) * (0.3 + 0.7 * look.moonIllumination));
    this.terrainUniforms.uNightTint.value = look.night;
    this.terrainUniforms.uWindStrength.value = windStrength;

    this.gradeUniforms.uTint.value.copy(look.gradeTint);

    this.mistPass.setLook(look);
    this.atmosphere.setLook({
      orbGlow: look.glow,
      dustColor: look.dustColor,
      dustOpacity: look.dustOpacity
    });
    this.ambient.setLook({ night: Math.min(1, look.night * 1.25), wind: windStrength });
    this.dreamers.setLook(moodProgress(timeOfDay), Math.min(1, look.night * 1.25));

    this.bloomStrength = look.bloomStrength;
    this.updateBloomActivation();
    this.updateNightPointLights(this.clock.elapsedTime);
  }

  private applyCameraAndShadowTexelSnapping(): void {
    const half = this.walk ? WALK_SHADOW_HALF : SHADOW_FRUSTUM_HALF;
    if (half !== this.shadowHalf) {
      const cam = this.sunLight.shadow.camera;
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.updateProjectionMatrix();
      this.shadowHalf = half;
      this.shadowStale = true;
    }
    const shadowTexel = (half * 2.0) / SHADOW_MAP_RES * (this.walk ? WALK_SHADOW_STEP_TEXELS : 1);
    const lightUp = new THREE.Vector3(0, 1, 0);
    const lightForward = this.activeLightDir.clone().negate().normalize();
    const lightRight = new THREE.Vector3().crossVectors(lightForward, lightUp).normalize();
    const lightOrthoUp = new THREE.Vector3().crossVectors(lightRight, lightForward).normalize();

    const targetCenter = this.walk?.head ?? this.logicalTarget;
    const lx = Math.round(targetCenter.dot(lightRight) / shadowTexel) * shadowTexel;
    const ly = Math.round(targetCenter.dot(lightOrthoUp) / shadowTexel) * shadowTexel;
    const lz = targetCenter.dot(lightForward);

    // Sliding along the light axis changes nothing in the map; a new texel step or light direction does.
    if (lx !== this.shadowWindowX || ly !== this.shadowWindowY || !this.shadowLightDir.equals(this.activeLightDir)) {
      this.shadowWindowX = lx;
      this.shadowWindowY = ly;
      this.shadowLightDir.copy(this.activeLightDir);
      this.shadowStale = true;
    }

    const snappedShadowTarget = new THREE.Vector3()
      .addScaledVector(lightRight, lx)
      .addScaledVector(lightOrthoUp, ly)
      .addScaledVector(lightForward, lz);

    this.sunLight.target.position.copy(snappedShadowTarget);
    this.sunLight.position
      .copy(snappedShadowTarget)
      .addScaledVector(this.activeLightDir, 56);
    this.sunLight.target.updateMatrixWorld();
  }

  /**
   * Decides whether the 2048 sun shadow map is drawn again this frame. It is when the
   * scene, the light or the shadow window changed (shadowStale), while a building is
   * being dragged or springing in, and, at a capped rate, while movers cast into it:
   * Träumer, trains and rides every second frame, swaying crowns and hovering rocks at 8 Hz.
   * The frame after the last mover stops draws once more so no old shadow stays behind.
   */
  private updateSunShadowMap(elapsed: number): void {
    const map = this.renderer.shadowMap;

    const animated = this.springAnims.length > 0 || this.draggingBuilding !== null;
    const movers = this.dreamers.hasVisibleFigures() || this.rideAnimations.length > 0;
    const swayers = this.windCrowns.length > 0 || this.hoverers.length > 0;
    const age = elapsed - this.lastShadowUpdate;
    this.shadowFramesSince++;

    const due = this.shadowStale
      || animated || this.shadowAnimatedWas
      || (!movers && this.shadowMoversWere)
      || (movers && ((this.shadowFramesSince >= 2 && age >= SHADOW_MOVER_MIN_INTERVAL) || age >= SHADOW_MOVER_MAX_INTERVAL))
      || (swayers && age >= SHADOW_SWAY_INTERVAL);
    this.shadowAnimatedWas = animated;
    this.shadowMoversWere = movers;
    if (!due) return;

    map.needsUpdate = true;
    this.shadowStale = false;
    this.lastShadowUpdate = elapsed;
    this.shadowFramesSince = 0;
  }

  private updateSpringAnimations(dt: number): void {
    for (let i = this.springAnims.length - 1; i >= 0; i--) {
      const anim = this.springAnims[i];
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);

      if (t >= 1) {
        anim.object.scale.setScalar(anim.baseScale);
        this.springAnims.splice(i, 1);
      } else {
        const damp = Math.exp(-6.2 * t);
        const bounce = Math.cos(t * Math.PI * 3.2) * damp * anim.strength;
        const sy = anim.baseScale * (1.0 - bounce * 0.58);
        const sxz = anim.baseScale * (1.0 + bounce * 0.29);
        anim.object.scale.set(sxz, Math.max(0.05, sy), sxz);
      }
    }
  }

  private updateVendingAudio(elapsed: number): void {
    const report = this.callbacks.onVendingProximity;
    if (!report || elapsed < this.nextVendingCheck) return;
    this.nextVendingCheck = elapsed + 0.1;
    const range = 4.5;
    let nearest = range;
    let pan = 0;
    const right = this.renderPass.camera.matrixWorld.elements;
    const listener = this.walk?.camera.position ?? this.logicalTarget;
    for (const building of this.world.getData().buildings) {
      if (building.type !== 'vending_machine') continue;
      const { x, z } = gridToWorldCenter(building.gridX, building.gridZ);
      const dx = x - listener.x;
      const dz = z - listener.z;
      const distance = Math.hypot(dx, dz) * (this.walk ? 1 : 1.65 / this.camera.zoom);
      if (distance >= nearest) continue;
      nearest = distance;
      pan = THREE.MathUtils.clamp((dx * right[0] + dz * right[2]) / range, -0.8, 0.8);
    }
    report((1 - nearest / range) ** 2, pan);
  }

  private updateWaveStrength(drift: number): void {
    const zoom = THREE.MathUtils.smoothstep(this.camera.zoom, 1.35, 3.15);
    // At the default 40% drift the overview moves by about three CSS pixels.
    const amplitudeCssPixels = 7.5 * drift * (1 - 0.8 * zoom);
    this.gradeUniforms.uWavePixels.value = this.graphicsOptions.dreamWaves
      ? amplitudeCssPixels * this.renderer.getPixelRatio()
      : 0;
  }

  private updateCamera(dt: number): boolean {
    if (this.walk) {
      // Walking keys take over from the watched Träumer
      if (this.walk.watching && !this.ride && (this.walk.stick.lengthSq() > 0.04 ||
          this.panKeys.has('w') || this.panKeys.has('a') || this.panKeys.has('s') || this.panKeys.has('d'))) {
        this.releaseEyes();
      }
      this.walk.update(dt, this.panKeys);
      this.walk.camera.updateMatrixWorld();
      return false;
    }

    if (this.hasLogicalCamState) {
      this.camera.position.copy(this.logicalCamPos);
      this.controls.target.copy(this.logicalTarget);
    }

    if (!this.stroke && Math.abs(this.pendingYawRemaining) > 0.001) {
      const step = this.pendingYawRemaining * Math.min(1, dt * 14.0);
      this.pendingYawRemaining -= step;
      const offset = this.camera.position.clone().sub(this.controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), step);
      this.camera.position.copy(this.controls.target).add(offset);
    }

    this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -22, 22);
    this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -22, 22);
    this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y, -0.3, 2.5);
    const panned = !this.stroke && this.panCamera(dt);
    if (panned) this.dreamers.setFollow(false);
    // Follow the selected Träumer: the camera drifts after it
    const follow = this.stroke ? null : this.dreamers.followTarget(this.followPoint);
    if (follow) {
      const shift = follow.sub(this.controls.target).setY(0).multiplyScalar(Math.min(1, dt * 2.5));
      this.controls.target.add(shift);
      this.camera.position.add(shift);
    }
    if (!this.stroke) this.controls.update();

    this.logicalCamPos.copy(this.camera.position);
    this.logicalTarget.copy(this.controls.target);
    return panned;
  }

  private animate = (): void => {
    this.animFrameId = requestAnimationFrame(this.animate);

    const frameSeconds = this.clock.getDelta();
    const dt = Math.min(0.05, frameSeconds);
    const elapsed = this.clock.elapsedTime;
    const panned = this.updateCamera(dt);
    this.applyCameraAndShadowTexelSnapping();
    this.updateVendingAudio(elapsed);

    this.skyMesh.position.copy(this.logicalTarget);

    const wind = this.world.getData().atmosphere.windStrength;
    this.gradeUniforms.uTime.value = elapsed;
    this.prisma.update(dt, frameSeconds);
    if (this.graphicsOptions.dreamWaves) this.updateWaveStrength(wind);
    const waveMoved = this.refreshWavePointer();
    if (this.hasPointer && (panned || (waveMoved && (this.activeTool !== null || this.draggingBuilding)))) {
      if (this.draggingBuilding) {
        if (this.draggingBuilding.hasMoved) this.updateDraggingState();
      } else {
        this.updateHoverAndPreview();
      }
    }

    // Keep the building tooltip anchored without replacing a Träumer's hover tooltip.
    if (this.activeTool === null && !this.draggingBuilding && !this.dreamers.hasHover()) {
      const activeId = this.hoveredBuildingId ?? this.selectedBuildingId;
      if (activeId) {
        const b = this.world.getData().buildings.find((item) => item.id === activeId);
        const def = b ? getBuildingDefinition(b.type) : undefined;
        if (b && def) {
          const fp = getEffectiveFootprint(def, b.rotation);
          const center = gridToWorldCenter(b.gridX, b.gridZ, fp.w, fp.d);
          const planeY = this.baseYFor(def, b.gridX, b.gridZ);
          this.emitBuildingTooltip(b, center.x, planeY, center.z, fp.w, fp.d);
        }
      }
    }

    this.terrainUniforms.uTime.value = elapsed;
    this.lawnWindClock += dt * wind * (0.45 + 0.55 * wind);
    this.terrainUniforms.uWindTime.value = this.lawnWindClock;
    this.terrainUniforms.uWindStrength.value = wind;
    // Orthographic zoom controls apparent size regardless of camera distance or device DPR.
    this.terrainUniforms.uMeadowDetail.value = this.walk ? 1 : THREE.MathUtils.smoothstep(this.camera.zoom, 1.35, 3.15);
    this.waterUniforms.uTime.value = elapsed;
    if (waterLightFx.uWaterLight.value) {
      waterLightFx.uWaterLightTime.value = this.cloudClock * 0.55;
      if (this.waterLight.dirty && this.lastResolver) {
        this.waterLight.update(this.world.getData(), this.moistureBuffer, this.buildingWater, this.buildingsGroup,
          this.lastResolver.occupancy);
      }
    }
    if (this.mistPass.enabled) this.mistPass.setTime(this.cloudClock);
    this.skyUniforms.uTime.value = elapsed;
    this.frameTime.value = elapsed;
    dreamFxUniforms.uTime.value = elapsed;
    this.cloudClock += dt * (0.6 + wind);
    cloudFx.uCloudTime.value = this.cloudClock;
    cloudFx.uColorDriftTime.value = elapsed;

    if (this.ghostRoot.visible) {
      this.ghostRingMat.opacity = 0.24 + Math.sin(elapsed * 4.5) * 0.08;
    }

    this.propManager.update(elapsed, wind);

    const swayAmp = 0.022 + wind * 0.09;
    const swaySpeed = 1.4 + wind * 2.0;
    for (const crown of this.windCrowns) {
      const phase = (crown.userData.windPhase as number) || 0;
      crown.rotation.z = Math.sin(elapsed * swaySpeed + phase) * swayAmp;
      crown.rotation.x = Math.cos(elapsed * swaySpeed * 0.78 + phase) * swayAmp * 0.65;
    }

    // Orbs hover and breathe; each has its own phase so the city never moves in lockstep.
    for (const orb of this.floatingOrbs) {
      const phase = (orb.userData.orbPhase as number) || 0;
      const baseY = (orb.userData.baseY as number) ?? orb.position.y;
      orb.position.y = baseY + Math.sin(elapsed * 0.8 + phase) * 0.06;
      const pulse = 1 + Math.sin(elapsed * 1.3 + phase * 1.7) * 0.05;
      orb.scale.setScalar(pulse);
    }

    // Floating rocks drift up and down and turn ever so slowly.
    for (const rock of this.hoverers) {
      const phase = (rock.userData.orbPhase as number) || 0;
      const baseY = (rock.userData.baseY as number) ?? rock.position.y;
      rock.position.y = baseY + Math.sin(elapsed * 0.45 + phase) * 0.09;
      rock.rotation.z = Math.sin(elapsed * 0.3 + phase) * 0.03;
    }

    for (const animateRide of this.rideAnimations) animateRide(elapsed, this.playRailSound);
    this.atmosphere.update(elapsed, wind);
    this.ambient.update(elapsed);
    this.dreamers.update(dt, elapsed);
    if (this.walk?.watching) {
      // After the Träumer has moved and been drawn, so the eyes ride exactly with its seat
      if (this.walk.followEyes(dt)) this.walk.camera.updateMatrixWorld();
      else this.releaseEyes(`${this.dreamers.getWatchedInfo()?.name ?? 'Der Träumer'} ist hineingegangen. Du gehst allein weiter.`);
    }
    this.skyUniforms.uWalk.value = this.walk ? 1 : 0;
    if (this.walk) {
      // The backdrop turns into the sky dome around the walk camera: sun and moon in place
      const cam = this.walk.camera;
      cam.updateMatrixWorld();
      this.skyUniforms.uCamRot.value.setFromMatrix4(cam.matrixWorld);
      const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
      this.skyUniforms.uTanFov.value.set(tan * cam.aspect, tan);
      this.placePlayerFigure(dt);
      // The walk's close haze thins out high up, so the wheel's top shows the whole island
      const high = this.ride ? THREE.MathUtils.smoothstep(this.walk.head.y, 0.8, 3.4) : 0;
      this.fog.density = this.fogBase * (15 - 11.5 * high);
    }
    if (elapsed >= this.nextDreamerInfo) {
      this.nextDreamerInfo = elapsed + 0.3;
      if (this.dreamers.hasSelection()) this.emitDreamerInfo();
      if (this.walk?.watching && !this.ride) this.emitEyeInfo();
      if (this.walk) {
        this.rideNearby = this.ride ? null : this.findRideNearby();
        this.emitRideInfo();
      }
      // Träumer walk in and out from under a resting pointer
      if (this.activeTool === null && this.hasPointer && !this.draggingBuilding) this.updateHoverAndPreview();
    }
    if (this.currentGlow > 0.05) {
      this.updateNightPointLights(elapsed);
    }
    this.updateSpringAnimations(dt);
    this.updateBurstParticles(dt);

    this.updateBuildingDrawMatrices();
    this.updateSunShadowMap(elapsed);
    this.renderer.info.reset();
    if (!this.walk) this.reflection.render(this.renderer, this.scene, this.camera, elapsed);
    this.lastRenderStats.reflectionCalls = this.renderer.info.render.calls;
    this.renderComposedScene();
    this.lastRenderStats.calls = this.renderer.info.render.calls;
    this.lastRenderStats.triangles = this.renderer.info.render.triangles;
    this.lastRenderStats.bloomActive = this.bloomPass.enabled;

    const frameEnd = performance.now();
    if (document.hidden) return;
    if (this.perfSampleStart === null) {
      this.perfSampleStart = frameEnd;
      return;
    }
    this.perfFrameCount++;
    const sampleDuration = frameEnd - this.perfSampleStart;
    if (sampleDuration >= 800) {
      this.lastRenderStats.fps = Math.round(this.perfFrameCount * 1000 / sampleDuration);
      this.perfSampleStart = frameEnd;
      this.perfFrameCount = 0;
      this.callbacks.onPerfStats?.(this.getRenderStats());
      if (!this.loggedInitialPerf && elapsed > 0.5) {
        this.loggedInitialPerf = true;
        console.info(
          `[Dreamcore Haven] renderer.info.render.calls = ${this.lastRenderStats.calls}, triangles = ${this.lastRenderStats.triangles}, bloomPass.enabled = ${this.bloomPass.enabled}`
        );
      }
    }
  };

  private onContextRestored = (): void => {
    this.renderPass.dispose();
    this.prisma.resetTrails();
    this.lawnPatterns.bake();
  };

  private handleResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;

    this.camera.left = -ISO_FRUSTUM_HALF_H * aspect;
    this.camera.right = ISO_FRUSTUM_HALF_H * aspect;
    this.camera.top = ISO_FRUSTUM_HALF_H;
    this.camera.bottom = -ISO_FRUSTUM_HALF_H;
    this.camera.updateProjectionMatrix();
    if (this.walk) {
      this.walk.camera.aspect = aspect;
      this.walk.camera.updateProjectionMatrix();
    }

    const pixelRatio = Math.min(window.devicePixelRatio, 2);
    if (this.renderer.getPixelRatio() !== pixelRatio) {
      this.renderer.setPixelRatio(pixelRatio);
      this.composer.setPixelRatio(pixelRatio);
    }
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.reflection.invalidate();

    this.skyUniforms.uResolution.value.set(w, h);
    this.gradeUniforms.uAspect.value = aspect;
    const bufferWidth = Math.max(1, Math.floor(w * pixelRatio));
    const bufferHeight = Math.max(1, Math.floor(h * pixelRatio));
    this.gradeUniforms.uTexel.value.set(1 / bufferWidth, 1 / bufferHeight);
    this.fxaaPass.uniforms.resolution.value.set(1 / bufferWidth, 1 / bufferHeight);
    fallFxUniforms.uViewportHeight.value = bufferHeight;
  };

  public dispose(): void {
    this.prisma.dispose();
    this.finishStroke();
    this.cancelHoldGrab();
    cancelAnimationFrame(this.animFrameId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);
    dom.removeEventListener('pointerdown', this.onPointerDown, true);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointercancel', this.finishStroke);
    dom.removeEventListener('lostpointercapture', this.finishStroke);
    dom.removeEventListener('pointerleave', this.onPointerLeave);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearPanKeys);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('resize', this.handleResize);
    this.unsubscribeWorld();
    this.disposeIslandRim();
    this.buildingBatches.dispose();
    this.propManager.dispose();
    this.atmosphere.dispose();
    this.ambient.dispose();
    this.dreamers.dispose();
    this.controls.dispose();
    this.fxaaPass.dispose();
    this.reflection.dispose();
    this.lawnPatterns.dispose();
    this.waterLight.dispose();
    this.indirectLight.dispose();
    this.waterUniforms.uFlowMap.value.dispose();
    this.mistPass.dispose();
    this.renderPass.dispose();
    this.bloomPass.dispose();
    this.gradePass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}

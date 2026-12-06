import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { RenderPixelatedPass } from 'three/examples/jsm/postprocessing/RenderPixelatedPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import {
  HALF_GRID,
  cellIndex,
  type BrushTool,
  isBrushTool,
  PlacedBuilding,
  ToolId,
  WorldStateManager,
  getNileCourse,
  getNileCenterWorldX,
  gridToWorldCenter,
  isInsideGrid
} from '../state/worldState';
import {
  DRY_LAND_HEIGHT,
  gradeBuildingPads,
  terrainHeightAt,
  updateContactShade,
  TERRAIN_SPAN,
  buildTerrainMeshes,
  createMoistureDataTexture,
  updateTerrainAndMoisture
} from './builders/terrainBuilder';
import { createDesertTerrainMaterial, DesertTerrainUniforms } from './shaders/desertTerrainShader';
import { createNileWaterMaterial, NileWaterUniforms } from './shaders/nileWaterShader';
import { createSkyDome, SkyUniforms } from './shaders/skyShader';
import { createRetroDitherPass, RetroDitherUniforms } from './shaders/retroPostShader';
import { getBuildingDefinition, getEffectiveFootprint } from './buildingRegistry';
import { AdjacencyResolver, type AdjacencyContext } from './AdjacencyResolver';
import { sharedWindowMaterial } from './builders/buildingBuilders';
import { buildFeluccaMesh, createNileBoatSpline } from './builders/boatBuilder';
import { crossedTiles, type BrushPoint } from './gridBrush';
import { BuildingBatches } from './BuildingBatches';
import { InstancedPropManager } from './InstancedPropManager';

interface SpringAnim {
  object: THREE.Object3D;
  elapsed: number;
  duration: number;
  baseScale: number;
  strength: number;
}

interface SandBurstParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  size: number;
  color: THREE.Color;
}

interface FeluccaAgent {
  mesh: THREE.Group;
  spline: THREE.CatmullRomCurve3;
  progress: number;
  baseSpeed: number;
  bobPhase: number;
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

export interface FloatingTooltipData {
  visible: boolean;
  x: number;
  y: number;
  title: string;
  subtitle: string;
}

export interface RenderStats {
  fps: number | null;
  calls: number;
  triangles: number;
  bloomActive: boolean;
}

export interface SceneCallbacks {
  onHoverChange?: (info: HoverInfo) => void;
  onFloatingTooltip?: (tooltip: FloatingTooltipData) => void;
  onPerfStats?: (stats: RenderStats) => void;
  onActionSound?: (
    kind: 'build' | 'upgrade' | 'canal' | 'demolish' | 'rotate' | 'invalid'
  ) => void;
}

const MAX_BURST_PARTICLES = 220;
const MAX_NIGHT_POINT_LIGHTS = 6; // Strict performance rule: max 6 active PointLights!
const AMBIENT_DUST_COUNT = 100;

const ISO_POLAR_ANGLE = Math.acos(1 / Math.sqrt(3)); // ~35.264° isometric elevation
const ISO_CAMERA_DISTANCE = 68;
const ISO_FRUSTUM_HALF_H = 18.0;
const KEYBOARD_PAN_SPEED = 12;
const KEYBOARD_PAN_KEYS = new Set(['w', 'a', 's', 'd']);
const SHADOW_FRUSTUM_HALF = 29.0;
const SHADOW_MAP_RES = 2048;

export class SceneManager {
  private container: HTMLElement;
  private world: WorldStateManager;
  private callbacks: SceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private controls: OrbitControls;

  private composer: EffectComposer;
  private pixelatedPass: RenderPixelatedPass;
  private regularRenderPass: RenderPass;
  private bloomPass: UnrealBloomPass;
  private retroDitherPass: ShaderPass;
  private retroDitherUniforms: RetroDitherUniforms;

  private retroEnabled = false;
  private pixelSize = 2;
  private nightBloomEnabled = true;
  private lastRenderStats: RenderStats = { fps: null, calls: 0, triangles: 0, bloomActive: false };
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
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private nightPointLights: THREE.PointLight[] = [];
  private activeLightAnchors: NightLightAnchor[] = [];
  private currentNightFactor = 0;
  private activeLightDir = new THREE.Vector3(-0.6, 0.5, 0.5).normalize();

  private moistureTexture: THREE.DataTexture;
  private moistureBuffer: Uint8Array;
  private terrainMesh: THREE.Mesh;
  private waterMesh: THREE.Mesh;

  private terrainUniforms: DesertTerrainUniforms;
  private waterUniforms: NileWaterUniforms;
  private skyUniforms: SkyUniforms;
  private skyMesh: THREE.Mesh;

  private buildingBatches = new BuildingBatches();
  private buildingsGroup = new THREE.Group();
  private boatsGroup = new THREE.Group();
  private propManager: InstancedPropManager;

  private renderKeys = new Map<string, string>();
  private buildingMeshes = new Map<string, THREE.Group>();
  private buildingHeights = new Map<string, number>();
  private boatCourse?: (z: number) => number;
  private feluccas: FeluccaAgent[] = [];
  private windCrowns: THREE.Object3D[] = [];
  private fireEmbers: THREE.Mesh[] = [];
  private springAnims: SpringAnim[] = [];

  private dustUniforms: {
    uTime: { value: number };
    uWindStrength: { value: number };
    uDustColor: { value: THREE.Color };
    uOpacity: { value: number };
  };
  private dustPoints: THREE.Points;

  // Tool, Selection, Drag-to-Move & Dashed 3D Bounding Box
  private gridMode: GridMode = 'auto';
  private activeTool: ToolId | null = null;
  private previewRotation = 0;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private hasPointer = false;
  private hoveredGrid = { gx: -1, gz: -1 };

  private hoveredBuildingId: string | null = null;
  private selectedBuildingId: string | null = null;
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
    pointerId: number; tool: BrushTool; recorded: boolean; visited: Set<number>;
    last: BrushPoint | null;
  } | null = null;

  private burstParticles: SandBurstParticle[] = [];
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

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    // 1. Renderer setup: antialias false & pixelRatio 1 in retro mode
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);

    // 2. Scene & Fog
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0xe8c999, 0.0038);
    this.scene.fog = this.fog;

    // 3. True Isometric OrthographicCamera (~35.264° elevation, looking upstream)
    const aspect = width / height;
    this.camera = new THREE.OrthographicCamera(
      -ISO_FRUSTUM_HALF_H * aspect,
      ISO_FRUSTUM_HALF_H * aspect,
      ISO_FRUSTUM_HALF_H,
      -ISO_FRUSTUM_HALF_H,
      6,
      142
    );
    this.camera.zoom = 2.45;
    this.camera.updateProjectionMatrix();

    const modernCourse = getNileCourse(world.getData().waterMask) === getNileCenterWorldX;
    const targetStart = modernCourse ? new THREE.Vector3(-3.7, 0.2, -12.0) : new THREE.Vector3(2.2, 0.2, -1.2);
    const isoOffset = ISO_CAMERA_DISTANCE / Math.sqrt(3);
    const horizontal = isoOffset * Math.SQRT2;
    this.camera.position.set(
      targetStart.x - horizontal * Math.sin(Math.PI / 8),
      targetStart.y + isoOffset,
      targetStart.z + horizontal * Math.cos(Math.PI / 8)
    );
    this.camera.lookAt(targetStart);

    // 4. OrbitControls adapted for Orthographic Isometric view
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.085;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = false;
    this.controls.minZoom = 0.6;
    this.controls.maxZoom = 3.2;
    this.controls.minPolarAngle = ISO_POLAR_ANGLE - 0.12;
    this.controls.maxPolarAngle = ISO_POLAR_ANGLE + 0.12;
    this.controls.target.copy(targetStart);
    this.controls.update();

    this.logicalCamPos.copy(this.camera.position);
    this.logicalTarget.copy(this.controls.target);
    this.hasLogicalCamState = true;

    // 5. Sky Dome
    const sky = createSkyDome();
    this.skyMesh = sky.mesh;
    this.skyUniforms = sky.uniforms;
    this.scene.add(this.skyMesh);

    // 6. Lighting (Hemisphere + Tight 2048x2048 Directional Sun + Max 6 PointLights)
    this.hemiLight = new THREE.HemisphereLight(0xffe6c6, 0xc69353, 1.65);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffdfa6, 2.3);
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
      const pl = new THREE.PointLight(0xff9c42, 0, 8.5, 1.7);
      pl.castShadow = false;
      pl.visible = false;
      this.nightPointLights.push(pl);
      this.scene.add(pl);
    }

    // 7. Moisture Texture + Terrain + Nile Water
    const moistureObj = createMoistureDataTexture();
    this.moistureTexture = moistureObj.texture;
    this.moistureBuffer = moistureObj.buffer;

    const terrainMatObj = createDesertTerrainMaterial(this.moistureTexture, TERRAIN_SPAN);
    this.terrainUniforms = terrainMatObj.uniforms;

    const waterMatObj = createNileWaterMaterial(this.moistureTexture, TERRAIN_SPAN);
    this.waterUniforms = waterMatObj.uniforms;

    const meshes = buildTerrainMeshes(terrainMatObj.material, waterMatObj.material);
    this.terrainMesh = meshes.terrainMesh;
    this.waterMesh = meshes.waterMesh;
    this.scene.add(this.terrainMesh);
    this.scene.add(this.waterMesh);

    // 8. Buildings, boats and shared prop batches
    this.propManager = new InstancedPropManager();
    this.scene.add(this.buildingsGroup, this.buildingBatches.root);
    this.scene.add(this.propManager.root);
    this.scene.add(this.boatsGroup);

    // 9. Ambient Dust Motes
    const dustObj = this.createAmbientDustMotes();
    this.dustPoints = dustObj.points;
    this.dustUniforms = dustObj.uniforms;
    this.scene.add(this.dustPoints);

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

    // 12. Sand/Dust Burst Particle System
    const burstSetup = this.createBurstSystem();
    this.burstPoints = burstSetup.points;
    this.burstPosAttr = burstSetup.posAttr;
    this.burstColAttr = burstSetup.colAttr;
    this.burstSizeAttr = burstSetup.sizeAttr;
    this.scene.add(this.burstPoints);

    // 13. Retro Post-Processing Pipeline (Unsampled RenderTarget)
    const composerTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: 0
    });
    this.composer = new EffectComposer(this.renderer, composerTarget);
    this.composer.setPixelRatio(1);
    this.composer.setSize(width, height);

    this.pixelatedPass = new RenderPixelatedPass(this.pixelSize, this.scene, this.camera, {
      depthEdgeStrength: 0.24,
      normalEdgeStrength: 0.13
    });

    // Exclude non-solid overlays/lines/particles from normal override pass
    const origPixRender = this.pixelatedPass.render.bind(this.pixelatedPass);
    this.pixelatedPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
      const prevSky = this.skyMesh.visible;
      const prevDust = this.dustPoints.visible;
      const prevBurst = this.burstPoints.visible;
      const prevGhost = this.ghostRoot.visible;
      const prevSelBox = this.selectionBoxGroup.visible;

      const origRender = renderer.render;
      renderer.render = (s: THREE.Object3D, c: THREE.Camera) => {
        if ((s as THREE.Scene).overrideMaterial) {
          const prevShadowAuto = renderer.shadowMap.autoUpdate;
          renderer.shadowMap.autoUpdate = false;
          this.skyMesh.visible = false;
          this.dustPoints.visible = false;
          this.burstPoints.visible = false;
          this.ghostRoot.visible = false;
          this.selectionBoxGroup.visible = false;
          const prevWater = this.waterMesh.visible;
          this.waterMesh.visible = false;
          origRender.call(renderer, s, c);
          renderer.shadowMap.autoUpdate = prevShadowAuto;
          this.waterMesh.visible = prevWater;
          this.skyMesh.visible = prevSky;
          this.dustPoints.visible = prevDust;
          this.burstPoints.visible = prevBurst;
          this.ghostRoot.visible = prevGhost;
          this.selectionBoxGroup.visible = prevSelBox;
        } else {
          origRender.call(renderer, s, c);
        }
      };

      try {
        origPixRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      } finally {
        renderer.render = origRender;
      }
    };

    this.regularRenderPass = new RenderPass(this.scene, this.camera);
    this.regularRenderPass.enabled = false;

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, width >> 1), Math.max(1, height >> 1)),
      0.26,
      0.45,
      0.88
    );
    this.bloomPass.enabled = false;

    const ditherObj = createRetroDitherPass();
    this.retroDitherPass = ditherObj.pass;
    this.retroDitherUniforms = ditherObj.uniforms;
    this.retroDitherUniforms.uPixelSize.value = this.pixelSize;

    const outputPass = new OutputPass();

    this.composer.addPass(this.pixelatedPass);
    this.composer.addPass(this.regularRenderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);
    this.composer.addPass(this.retroDitherPass);

    // 14. Initial world sync
    this.rebuildTerrain();
    this.syncObjects({});
    this.applyAtmosphere();

    this.unsubscribeWorld = this.world.subscribe((ev) => {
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

    (window as unknown as { __nileGetRenderStats?: () => RenderStats }).__nileGetRenderStats =
      () => this.getRenderStats();

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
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

    this.setRetroEnabled(this.retroEnabled);
    this.animate();
  }

  // --- Retro Pipeline Controls ---
  public isRetroEnabled(): boolean {
    return this.retroEnabled;
  }

  public setRetroEnabled(enabled: boolean): void {
    this.retroEnabled = enabled;
    const pr = enabled ? 1 : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);

    this.pixelatedPass.enabled = enabled;
    this.retroDitherPass.enabled = enabled;
    this.regularRenderPass.enabled = !enabled;

    this.handleResize();
  }

  public getPixelSize(): number {
    return this.pixelSize;
  }

  public setPixelSize(size: number): void {
    const clamped = Math.max(1, Math.min(4, Math.round(size)));
    this.pixelSize = clamped;
    this.pixelatedPass.setPixelSize(clamped);
    this.retroDitherUniforms.uPixelSize.value = clamped;
  }

  public isNightBloomEnabled(): boolean {
    return this.nightBloomEnabled;
  }

  public setNightBloomEnabled(enabled: boolean): void {
    this.nightBloomEnabled = enabled;
    this.updateBloomActivation();
  }

  public rotateCameraStep(direction: 1 | -1): void {
    this.pendingYawRemaining += direction * (Math.PI * 0.5);
    this.callbacks.onActionSound?.('rotate');
  }

  public getRenderStats(): RenderStats {
    return { ...this.lastRenderStats };
  }

  private updateBloomActivation(): void {
    const isDuskOrNight = this.currentNightFactor > 0.12;
    this.bloomPass.enabled = this.nightBloomEnabled && isDuskOrNight;
    if (this.bloomPass.enabled) {
      this.bloomPass.strength = THREE.MathUtils.lerp(0.08, 0.28, this.currentNightFactor);
    }
  }

  public setGridMode(mode: GridMode): void {
    this.gridMode = mode;
    this.terrainUniforms.uGridOpacity.value =
      mode === 'on' || (mode === 'auto' && this.activeTool !== null) ? 0.22 : 0;
  }

  public setActiveTool(tool: ToolId | null): void {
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
    this.buildingsGroup.updateMatrixWorld();
    this.boatsGroup.updateMatrixWorld();
    this.buildingBatches.update();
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
      this.composer.render();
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

    const title =
      def.maxLevel > 1 ? `${def.label} (Stufe ${b.level}/${def.maxLevel})` : def.label;
    const clickHint = b.level < def.maxLevel ? 'Klick: Ausbauen • '
      : def.supportsVariantCycle ? 'Klick: Variante • ' : '';
    const subtitle = subtitleOverride ?? `${clickHint}Ziehen: Verschieben`;

    const anchor = new THREE.Vector3(
      worldX + fpW * 0.25,
      baseY,
      worldZ + fpD * 0.45
    );
    const screen = this.projectWorldToScreen(anchor);
    this.callbacks.onFloatingTooltip?.({
      visible: true,
      x: THREE.MathUtils.clamp(screen.x, 110, Math.max(120, this.container.clientWidth - 110)),
      y: THREE.MathUtils.clamp(
        screen.y + 34,
        50,
        Math.max(60, this.container.clientHeight - 105)
      ),
      title,
      subtitle
    });
  }

  private createAmbientDustMotes() {
    const geo = new THREE.BufferGeometry();
    const basePos = new Float32Array(AMBIENT_DUST_COUNT * 3);
    const seeds = new Float32Array(AMBIENT_DUST_COUNT);

    for (let i = 0; i < AMBIENT_DUST_COUNT; i++) {
      basePos[i * 3] = (Math.random() - 0.5) * 40;
      basePos[i * 3 + 1] = 0.45 + Math.random() * 4.2;
      basePos[i * 3 + 2] = (Math.random() - 0.5) * 40;
      seeds[i] = Math.random() * 100.0;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const uniforms = {
      uTime: { value: 0 },
      uWindStrength: { value: 0.45 },
      uDustColor: { value: new THREE.Color(0xffe4a8) },
      uOpacity: { value: 0.14 }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uWindStrength;
        varying float vTwinkle;

        void main() {
          vec3 p = position;
          float drift = uTime * (0.22 + uWindStrength * 0.45);
          p.x = mod(p.x + 20.0 + drift + sin(uTime * 0.45 + aSeed) * 0.8, 40.0) - 20.0;
          p.z = mod(p.z + 20.0 + drift * 0.4 + cos(uTime * 0.38 + aSeed) * 0.8, 40.0) - 20.0;
          p.y += sin(uTime * 0.7 + aSeed * 3.1) * 0.22;

          vTwinkle = 0.35 + 0.65 * sin(uTime * 1.9 + aSeed * 7.3);

          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = 1.5;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uDustColor;
        uniform float uOpacity;
        varying float vTwinkle;

        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          gl_FragColor = vec4(uDustColor, (1.0 - d * 2.0) * vTwinkle * uOpacity);
        }
      `
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 5;
    return { points, uniforms };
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
          vec2 c = abs(gl_PointCoord - vec2(0.5));
          if (max(c.x, c.y) > 0.45) discard;
          gl_FragColor = vec4(vColor, 0.82);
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
    palette: 'sand' | 'water' | 'gold' = 'sand'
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
          ? new THREE.Color().setHSL(0.52 + Math.random() * 0.04, 0.48, 0.68)
          : palette === 'gold'
          ? new THREE.Color().setHSL(0.11 + Math.random() * 0.03, 0.68, 0.72)
          : new THREE.Color().setHSL(0.09 + Math.random() * 0.03, 0.45, 0.7);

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

  private syncFeluccaFleet(): void {
    const buildings = this.world.getData().buildings;
    const dockCount = buildings.filter((b) => b.type === 'nile_dock').length;
    const targetCount = 2 + Math.min(2, Math.max(0, dockCount - 1));

    while (this.feluccas.length > targetCount) {
      const removed = this.feluccas.pop();
      if (removed) {
        this.boatsGroup.remove(removed.mesh);
      }
    }

    const configs = [
      { lane: -0.82, reverse: false, startT: 0.36, speed: 0.022, seed: 8101 },
      { lane: 0.84, reverse: true, startT: 0.44, speed: 0.019, seed: 8202 },
      { lane: 0.08, reverse: false, startT: 0.62, speed: 0.025, seed: 8303 },
      { lane: -0.22, reverse: true, startT: 0.18, speed: 0.021, seed: 8404 }
    ];

    const course = getNileCourse(this.world.getData().waterMask);
    if (course !== this.boatCourse) {
      this.feluccas.forEach((boat, i) => {
        boat.spline = createNileBoatSpline(configs[i].lane, configs[i].reverse, course);
      });
      this.boatCourse = course;
    }
    while (this.feluccas.length < targetCount) {
      const idx = this.feluccas.length;
      const cfg = configs[idx % configs.length];
      const mesh = buildFeluccaMesh(cfg.seed);
      const spline = createNileBoatSpline(cfg.lane, cfg.reverse, course);
      this.boatsGroup.add(mesh);
      this.feluccas.push({
        mesh,
        spline,
        progress: cfg.startT,
        baseSpeed: cfg.speed,
        bobPhase: idx * 1.9
      });
    }
  }

  private updateFeluccas(dt: number, elapsed: number, windStrength: number): void {
    const speedMult = 0.78 + windStrength * 0.65;
    const pos = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();

    for (const boat of this.feluccas) {
      boat.progress = (boat.progress + boat.baseSpeed * speedMult * dt) % 1.0;
      const t = boat.progress;
      const tAhead = Math.min(0.999, t + 0.008);

      boat.spline.getPointAt(t, pos);
      boat.spline.getPointAt(tAhead, lookTarget);

      const bobY = Math.sin(elapsed * 2.2 + boat.bobPhase) * (0.014 + windStrength * 0.012);
      boat.mesh.position.set(pos.x, 0.02 + bobY, pos.z);
      boat.mesh.lookAt(lookTarget.x, 0.02 + bobY, lookTarget.z);
      boat.mesh.rotation.z +=
        Math.sin(elapsed * 1.7 + boat.bobPhase) * (0.03 + windStrength * 0.04);

      const edgeFade = Math.min(
        THREE.MathUtils.smoothstep(t, 0.0, 0.05),
        THREE.MathUtils.smoothstep(1.0 - t, 0.0, 0.05)
      );
      boat.mesh.scale.setScalar(Math.max(0.001, edgeFade));
    }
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
        flicker: priority >= 3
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
    const glow = THREE.MathUtils.smoothstep(this.currentNightFactor, 0.16, 0.7);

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

      const flickerMod = anchor.flicker
        ? 0.88 + Math.sin(elapsed * 10.5 + i * 2.3) * 0.14 + Math.cos(elapsed * 16.7) * 0.06
        : 1.0;
      light.intensity = glow * 1.65 * flickerMod;
    }
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const key = e.key.toLowerCase();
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
      this.setActiveTool(null);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.panKeys.delete(e.key.toLowerCase());
  };

  private clearPanKeys = (): void => {
    this.finishStroke();
    this.panKeys.clear();
  };

  private onVisibilityChange = (): void => {
    this.clearPanKeys();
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
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.hasPointer = true;
  }

  private raycastWorldPlane(planeY: number): THREE.Vector3 | null {
    if (!this.hasPointer) return null;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, hit);
  }

  /**
   * Finds a placed building either via direct 3D mesh raycast (so tall pyramids/obelisks/temples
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

    const groundHit = this.raycastWorldPlane(DRY_LAND_HEIGHT);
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

    const planeY = def.placementRule === 'water' ? 0.0 : DRY_LAND_HEIGHT;
    const hit = this.raycastWorldPlane(planeY);
    if (!hit) return;

    const fp = getEffectiveFootprint(def, drag.targetRotation);
    const gx = Math.round(hit.x - drag.grabOffsetX + HALF_GRID - fp.w * 0.5);
    const gz = Math.round(hit.z - drag.grabOffsetZ + HALF_GRID - fp.d * 0.5);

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
      const planeY = def.placementRule === 'water' ? 0.0 : DRY_LAND_HEIGHT;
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
    const y = stroke.tool === 'demolish' ? DRY_LAND_HEIGHT * 0.5 : DRY_LAND_HEIGHT;
    const hit = this.raycastWorldPlane(y);
    if (!hit) return;
    const end: BrushPoint = {
      x: hit.x + HALF_GRID, z: hit.z + HALF_GRID, screenX: this.pointerNdc.x, screenY: this.pointerNdc.y
    };
    const cells = crossedTiles(stroke.last ?? end, end).filter(({ gx, gz }) => {
      const index = cellIndex(gx, gz);
      if (stroke.visited.has(index)) return false;
      stroke.visited.add(index);
      return true;
    });
    stroke.last = end;
    if (!cells.length) return;
    const painted = this.world.paintTiles(stroke.tool, cells, this.previewRotation, !stroke.recorded);
    if (!painted.length) return;
    stroke.recorded = true;
    const canal = stroke.tool === 'dig_canal';
    for (const { gx, gz } of painted) {
      const c = gridToWorldCenter(gx, gz);
      this.spawnBurst(c.x, canal ? 0.05 : DRY_LAND_HEIGHT, c.z, 0.65, canal ? 'water' : 'sand');
    }
    this.callbacks.onActionSound?.(canal ? 'canal' : stroke.tool === 'demolish' ? 'demolish' : 'build');
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.stroke && this.stroke.pointerId !== e.pointerId) return;
    this.updatePointerNdc(e);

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
    this.updatePointerNdc(e);
    this.pointerDownPos = { x: e.clientX, y: e.clientY, button: e.button };

    if (this.stroke) return;
    if (e.button === 0 && isBrushTool(this.activeTool)) {
      this.controls.enabled = false;
      this.stroke = { pointerId: e.pointerId, tool: this.activeTool, recorded: false, visited: new Set(), last: null };
      this.renderer.domElement.setPointerCapture(e.pointerId);
      this.updateHoverAndPreview();
      this.paintToPointer();
      return;
    }

    // Selection Mode: start Drag-to-Move if pressing Left-Button on an existing building!
    if (e.button === 0 && this.activeTool === null) {
      const picked = this.pickPlacedBuildingUnderCursor();
      if (picked) {
        const def = getBuildingDefinition(picked.type)!;
        const fp = getEffectiveFootprint(def, picked.rotation);
        const center = gridToWorldCenter(picked.gridX, picked.gridZ, fp.w, fp.d);
        const hit = this.raycastWorldPlane(def.placementRule === 'water' ? 0 : DRY_LAND_HEIGHT);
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
          hasMoved: false
        };
        this.controls.enabled = false;
      } else {
        this.selectedBuildingId = null;
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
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

      if (drag.hasMoved) {
        const moved = this.world.moveBuilding(
          drag.id,
          drag.targetGridX,
          drag.targetGridZ,
          drag.targetRotation
        );
        if (moved && def) {
          const fp = getEffectiveFootprint(def, moved.rotation);
          const center = gridToWorldCenter(moved.gridX, moved.gridZ, fp.w, fp.d);
          const planeY = def.placementRule === 'water' ? 0.0 : DRY_LAND_HEIGHT;
          this.buildingMeshes.get(drag.id)?.position.set(center.x, planeY, center.z);
          this.spawnBurst(center.x, planeY, center.z, Math.max(fp.w, fp.d) * 0.65, 'sand');
          this.callbacks.onActionSound?.('build');
          this.rebuildNightLightAnchors();
        } else {
          // Revert back to original cell cleanly
          if (def && liveMesh) {
            const fp = getEffectiveFootprint(def, drag.origRotation);
            const center = gridToWorldCenter(drag.origGridX, drag.origGridZ, fp.w, fp.d);
            const planeY = def.placementRule === 'water' ? 0.0 : DRY_LAND_HEIGHT;
            liveMesh.position.set(center.x, planeY, center.z);
            liveMesh.rotation.y = -drag.origRotation * (Math.PI * 0.5);
          }
          this.callbacks.onActionSound?.('invalid');
        }
      } else {
        const b = this.world.getData().buildings.find(item => item.id === drag.id);
        if (b && def && b.level < def.maxLevel) {
          this.world.placeOrUpgradeBuilding(b.type, b.gridX, b.gridZ, b.rotation);
          this.callbacks.onActionSound?.('upgrade');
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

      const hoveredBld = this.hasPointer ? this.pickPlacedBuildingUnderCursor() : undefined;
      this.hoveredBuildingId = hoveredBld?.id ?? null;
      this.renderer.domElement.style.cursor = hoveredBld ? 'grab' : 'default';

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
          const planeY = def.placementRule === 'water' ? 0.0 : DRY_LAND_HEIGHT;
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

    const cursorHit = this.raycastWorldPlane(DRY_LAND_HEIGHT);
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
      this.ghostRoot.position.set(center.x, DRY_LAND_HEIGHT, center.z);
      this.ghostModelHolder.rotation.y = 0;
      this.ghostRoot.visible = true;
      this.setDashedSelectionBox(
        center.x,
        DRY_LAND_HEIGHT,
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
        label: 'Kanal graben',
        hint: valid
          ? 'Klicken oder ziehen, um einen Kanal zu graben'
          : 'Nur auf freiem, trockenem Wüstenboden möglich'
      });
      return;
    }

    if (this.activeTool === 'demolish') {
      const hit = this.raycastWorldPlane(DRY_LAND_HEIGHT * 0.5);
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
        this.setDashedSelectionBox(
          center.x,
          DRY_LAND_HEIGHT,
          center.z,
          fp.w,
          h,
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
          ? 'Klicken oder ziehen, um Bauwerke abzutragen'
          : canDemo
          ? 'Klicken, um Kanal wieder mit Wüstensand zu füllen'
          : 'Kein Bauwerk oder künstlicher Kanal auf dieser Kachel'
      });
      return;
    }

    const def = getBuildingDefinition(this.activeTool);
    if (!def) {
      this.ghostRoot.visible = false;
      this.selectionBoxGroup.visible = false;
      return;
    }

    const planeY = def.placementRule === 'water' ? 0.0 : DRY_LAND_HEIGHT;
    const hit = this.raycastWorldPlane(planeY);
    if (!hit) {
      this.ghostRoot.visible = false;
      this.selectionBoxGroup.visible = false;
      return;
    }

    const fp = getEffectiveFootprint(def, this.previewRotation);
    const gx = Math.round(hit.x + HALF_GRID - fp.w * 0.5);
    const gz = Math.round(hit.z + HALF_GRID - fp.d * 0.5);
    this.hoveredGrid = { gx, gz };

    const check = this.world.validatePlacement(def.id, gx, gz, this.previewRotation);

    if (check.upgradeBuildingId) {
      const target = this.world
        .getData()
        .buildings.find((b) => b.id === check.upgradeBuildingId);
      if (target) {
        const targetFp = getEffectiveFootprint(def, target.rotation);
        const center = gridToWorldCenter(target.gridX, target.gridZ, targetFp.w, targetFp.d);
        const nextLevel = Math.min(def.maxLevel, target.level + 1);
        this.ensureGhostModel(`${def.id}_lv${nextLevel}`, () =>
          def.buildMesh(target.seed, nextLevel)
        );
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
          2.35,
          targetFp.d,
          0xfde047,
          0xfbbf24,
          0.22
        );

        this.callbacks.onHoverChange?.({
          visible: true,
          valid: true,
          isUpgrade: true,
          label: `${def.label} ausbauen (Stufe ${nextLevel}/${def.maxLevel})`,
          hint: 'Klicken zum monumentalen Ausbau!'
        });
        return;
      }
    }

    const displayRot = check.suggestedRotation ?? this.previewRotation;
    const displayFp = getEffectiveFootprint(def, displayRot);
    const center = gridToWorldCenter(gx, gz, displayFp.w, displayFp.d);

    this.ensureGhostModel(`${def.id}_lv1`, () => def.buildMesh(777, 1));
    this.setGhostColors(check.valid, false);
    this.ghostPadMesh.scale.set(displayFp.w * 0.98, 1, displayFp.d * 0.98);
    this.ghostRoot.position.set(center.x, planeY, center.z);
    this.ghostModelHolder.rotation.y = -displayRot * (Math.PI * 0.5);
    this.ghostRoot.visible = true;

    const previewHeight =
      def.id === 'pyramid' || def.id === 'obelisk'
        ? 1.95
        : def.id === 'column_temple' || def.id === 'sphinx'
        ? 1.25
        : def.id === 'sandstone_path'
        ? 0.12
        : def.id === 'oasis_farm'
        ? 0.45
        : 1.05;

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
      label: def.label,
      hint: check.valid
        ? isBrushTool(this.activeTool) ? 'Klicken oder ziehen zum Platzieren · [R] Drehen'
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
      this.previewRotation
    );

    if (res) {
      const def = getBuildingDefinition(res.building.type);
      const fp = def ? getEffectiveFootprint(def, res.building.rotation) : { w: 1, d: 1 };
      const c = gridToWorldCenter(res.building.gridX, res.building.gridZ, fp.w, fp.d);
      const baseY = def?.placementRule === 'water' ? 0.05 : DRY_LAND_HEIGHT;
      this.spawnBurst(
        c.x,
        baseY,
        c.z,
        Math.max(fp.w, fp.d) * 0.72,
        res.action === 'upgraded' ? 'gold' : 'sand'
      );
      this.callbacks.onActionSound?.(res.action === 'upgraded' ? 'upgrade' : 'build');
    } else {
      this.callbacks.onActionSound?.('invalid');
    }
  }

  private rebuildTerrain(): void {
    const data = this.world.getData();
    updateTerrainAndMoisture(
      this.terrainMesh.geometry,
      this.moistureTexture,
      this.moistureBuffer,
      data.waterMask,
      data.buildings
    );
  }

  private collectAnimatedSceneNodes(): void {
    this.windCrowns = [];
    this.fireEmbers = [];
    const scan = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj.userData.isWindCrown) {
          this.windCrowns.push(obj);
        }
        if (obj.userData.isFireEmber && (obj as THREE.Mesh).isMesh) {
          this.fireEmbers.push(obj as THREE.Mesh);
        }
      });
    };
    scan(this.buildingsGroup);
    scan(this.boatsGroup);
  }

  private syncObjects(opts: {
    addedBuildingIds?: string[];
    upgradedBuildingIds?: string[];
    cycledBuildingId?: string;
  }): void {
    const data = this.world.getData();
    const addedBldSet = new Set(opts.addedBuildingIds ?? []);
    const upgradedBldSet = new Set(opts.upgradedBuildingIds ?? []);

    const resolver = new AdjacencyResolver(data);
    for (const [id, mesh] of this.buildingMeshes) {
      if (!resolver.contexts.has(id)) this.removeBuildingMesh(id, mesh);
    }
    const bbox = new THREE.Box3();
    for (const b of data.buildings) {
      const ctx = resolver.contexts.get(b.id)!;
      const key = JSON.stringify([b.type, b.gridX, b.gridZ, b.level, b.seed, ctx]);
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
    this.propManager.rebuild(data, resolver.occupancy, (x, z) => terrainHeightAt(this.terrainMesh.geometry, x, z));
    this.syncFeluccaFleet();
    this.buildingBatches.sync(this.buildingsGroup, this.boatsGroup);
    this.collectAnimatedSceneNodes();
    this.rebuildNightLightAnchors();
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
    const group = def.buildMesh(b.seed, b.level, adjacency);

    const baseY = def.placementRule === 'water' ? 0.0 : DRY_LAND_HEIGHT;
    group.position.set(center.x, baseY, center.z);
    group.rotation.y = -b.rotation * (Math.PI * 0.5);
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
    const { timeOfDay, windStrength } = this.world.getData().atmosphere;

    const sunAngle = (timeOfDay - 0.25) * Math.PI * 2;
    const sunElevation = Math.sin(sunAngle + Math.PI * 0.24);
    const sunAzimuth = Math.cos(sunAngle + Math.PI * 0.24);

    const sunDir = new THREE.Vector3(
      0.70 + sunAzimuth * 0.24,
      Math.max(-0.45, sunElevation * 0.78),
      0.36 + Math.sin(sunAngle * 0.5) * 0.22
    ).normalize();

    const moonDir = new THREE.Vector3(
      -sunDir.x,
      Math.max(0.3, -sunDir.y + 0.35),
      -sunDir.z
    ).normalize();

    const nightFactor = THREE.MathUtils.smoothstep(-sunDir.y, -0.08, 0.2);
    this.currentNightFactor = nightFactor;

    const goldenFactor =
      (1.0 - THREE.MathUtils.smoothstep(Math.abs(sunDir.y - 0.26), 0.0, 0.36)) *
      (1.0 - nightFactor * 0.85);

    const dawnAccent =
      Math.max(0, 1.0 - Math.abs(timeOfDay - 0.16) / 0.08) * (1.0 - nightFactor * 0.6);

    const noonZenith = new THREE.Color(0x568cb5);
    const noonHorizon = new THREE.Color(0xe6dcc8);
    const goldZenith = new THREE.Color(0x5b7fa1);
    const goldHorizon = new THREE.Color(0xeabf86);
    const dawnHorizon = new THREE.Color(0xe69a88);
    const nightZenith = new THREE.Color(0x0b1322);
    const nightHorizon = new THREE.Color(0x18263d);

    const zenithCol = noonZenith
      .clone()
      .lerp(goldZenith, goldenFactor)
      .lerp(nightZenith, nightFactor);

    const horizonCol = noonHorizon
      .clone()
      .lerp(goldHorizon, goldenFactor)
      .lerp(dawnHorizon, dawnAccent * 0.5)
      .lerp(nightHorizon, nightFactor);

    const sunCol = new THREE.Color(0xfff0d6)
      .lerp(new THREE.Color(0xf6be77), goldenFactor)
      .lerp(new THREE.Color(0xf09f89), dawnAccent * 0.4)
      .lerp(new THREE.Color(0x6e8ec4), nightFactor);

    this.activeLightDir.copy(nightFactor > 0.65 ? moonDir : sunDir);
    this.sunLight.color.copy(sunCol);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.05, 0.38, nightFactor);

    this.hemiLight.color.setHex(0xffe6c6).lerp(nightZenith, nightFactor * 0.94);
    this.hemiLight.groundColor
      .setHex(0xc69353)
      .lerp(new THREE.Color(0x1c2233), nightFactor * 0.85);
    this.hemiLight.intensity = THREE.MathUtils.lerp(1.65, 0.31, nightFactor);

    const fogCol = horizonCol.clone().lerp(new THREE.Color(0xe8c999), 0.54 * (1 - nightFactor));
    this.fog.color.copy(fogCol);

    const windowGlow = THREE.MathUtils.smoothstep(nightFactor, 0.14, 0.68);
    sharedWindowMaterial.emissiveIntensity = windowGlow * 2.2;
    sharedWindowMaterial.color.setHex(windowGlow > 0.12 ? 0xffbe6b : 0x382619);

    this.dustUniforms.uWindStrength.value = windStrength;
    this.dustUniforms.uDustColor.value
      .setHex(0xffe19c)
      .lerp(new THREE.Color(0x88b4ff), nightFactor * 0.65);
    this.dustUniforms.uOpacity.value = THREE.MathUtils.lerp(0.14, 0.06, nightFactor);

    this.skyUniforms.uSunDir.value.copy(sunDir);
    this.skyUniforms.uMoonDir.value.copy(moonDir);
    this.skyUniforms.uSkyZenith.value.copy(zenithCol);
    this.skyUniforms.uSkyHorizon.value.copy(horizonCol);
    this.skyUniforms.uSkyGround.value.copy(fogCol);
    this.skyUniforms.uSunGlowColor.value.copy(sunCol);
    this.skyUniforms.uNightFactor.value = nightFactor;

    this.waterUniforms.uSunDir.value.copy(this.activeLightDir);
    this.waterUniforms.uSunColor.value.copy(sunCol);
    this.waterUniforms.uSkyHorizonColor.value.copy(horizonCol);
    this.waterUniforms.uSkyZenithColor.value.copy(zenithCol);
    this.waterUniforms.uFogColor.value.copy(fogCol);
    this.waterUniforms.uWindStrength.value = windStrength;
    this.waterUniforms.uNightFactor.value = nightFactor;

    this.updateBloomActivation();
    this.updateNightPointLights(this.clock.elapsedTime);
  }

  private applyCameraAndShadowTexelSnapping(): void {
    const shadowTexel = (SHADOW_FRUSTUM_HALF * 2.0) / SHADOW_MAP_RES;
    const lightUp = new THREE.Vector3(0, 1, 0);
    const lightForward = this.activeLightDir.clone().negate().normalize();
    const lightRight = new THREE.Vector3().crossVectors(lightForward, lightUp).normalize();
    const lightOrthoUp = new THREE.Vector3().crossVectors(lightRight, lightForward).normalize();

    const targetCenter = this.logicalTarget.clone();
    const lx = Math.round(targetCenter.dot(lightRight) / shadowTexel) * shadowTexel;
    const ly = Math.round(targetCenter.dot(lightOrthoUp) / shadowTexel) * shadowTexel;
    const lz = targetCenter.dot(lightForward);

    const snappedShadowTarget = new THREE.Vector3()
      .addScaledVector(lightRight, lx)
      .addScaledVector(lightOrthoUp, ly)
      .addScaledVector(lightForward, lz);

    this.sunLight.target.position.copy(snappedShadowTarget);
    this.sunLight.position
      .copy(snappedShadowTarget)
      .addScaledVector(this.activeLightDir, 56);
    this.sunLight.target.updateMatrixWorld();

    if (!this.retroEnabled) return;

    this.camera.updateMatrixWorld();
    const e = this.camera.matrixWorld.elements;
    const camRight = new THREE.Vector3(e[0], e[1], e[2]).normalize();
    const camUp = new THREE.Vector3(e[4], e[5], e[6]).normalize();

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const lowW = Math.max(1, Math.floor(w / this.pixelSize));
    const lowH = Math.max(1, Math.floor(h / this.pixelSize));

    const worldPerPixelX = (this.camera.right - this.camera.left) / this.camera.zoom / lowW;
    const worldPerPixelY = (this.camera.top - this.camera.bottom) / this.camera.zoom / lowH;

    const curU = this.camera.position.dot(camRight);
    const curV = this.camera.position.dot(camUp);

    const snappedU = Math.round(curU / worldPerPixelX) * worldPerPixelX;
    const snappedV = Math.round(curV / worldPerPixelY) * worldPerPixelY;

    this.camera.position.addScaledVector(camRight, snappedU - curU);
    this.camera.position.addScaledVector(camUp, snappedV - curV);
    this.camera.updateMatrixWorld();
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

  private animate = (): void => {
    this.animFrameId = requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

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
    if (!this.stroke) this.controls.update();

    this.logicalCamPos.copy(this.camera.position);
    this.logicalTarget.copy(this.controls.target);
    this.applyCameraAndShadowTexelSnapping();

    this.skyMesh.position.copy(this.logicalTarget);

    if (panned && this.hasPointer) {
      if (this.draggingBuilding) {
        if (this.draggingBuilding.hasMoved) this.updateDraggingState();
      } else {
        this.updateHoverAndPreview();
      }
    }

    // Keep floating tooltip anchored smoothly if camera pans/zooms while a building is selected/hovered
    if (this.activeTool === null && !this.draggingBuilding) {
      const activeId = this.hoveredBuildingId ?? this.selectedBuildingId;
      if (activeId) {
        const b = this.world.getData().buildings.find((item) => item.id === activeId);
        const def = b ? getBuildingDefinition(b.type) : undefined;
        if (b && def) {
          const fp = getEffectiveFootprint(def, b.rotation);
          const center = gridToWorldCenter(b.gridX, b.gridZ, fp.w, fp.d);
          const planeY = def.placementRule === 'water' ? 0.0 : DRY_LAND_HEIGHT;
          this.emitBuildingTooltip(b, center.x, planeY, center.z, fp.w, fp.d);
        }
      }
    }

    this.terrainUniforms.uTime.value = elapsed;
    this.waterUniforms.uTime.value = elapsed;
    this.skyUniforms.uTime.value = elapsed;
    this.dustUniforms.uTime.value = elapsed;

    if (this.ghostRoot.visible) {
      this.ghostRingMat.opacity = 0.24 + Math.sin(elapsed * 4.5) * 0.08;
    }

    const wind = this.world.getData().atmosphere.windStrength;
    this.propManager.update(elapsed, wind);

    const swayAmp = 0.022 + wind * 0.09;
    const swaySpeed = 1.4 + wind * 2.0;
    for (const crown of this.windCrowns) {
      const phase = (crown.userData.windPhase as number) || 0;
      crown.rotation.z = Math.sin(elapsed * swaySpeed + phase) * swayAmp;
      crown.rotation.x = Math.cos(elapsed * swaySpeed * 0.78 + phase) * swayAmp * 0.65;
    }

    for (const ember of this.fireEmbers) {
      const phase = (ember.userData.firePhase as number) || 0;
      const flicker =
        0.88 + Math.sin(elapsed * 11.0 + phase) * 0.16 + Math.cos(elapsed * 17.3) * 0.08;
      ember.scale.set(flicker, 0.9 + flicker * 0.22, flicker);
    }

    this.updateFeluccas(dt, elapsed, wind);
    if (this.currentNightFactor > 0.1) {
      this.updateNightPointLights(elapsed);
    }
    this.updateSpringAnimations(dt);
    this.updateBurstParticles(dt);

    this.updateBuildingDrawMatrices();
    this.renderer.info.reset();
    this.composer.render();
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
          `[Nile Haven] renderer.info.render.calls = ${this.lastRenderStats.calls}, triangles = ${this.lastRenderStats.triangles}, bloomPass.enabled = ${this.bloomPass.enabled}`
        );
      }
    }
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

    const pr = this.retroEnabled ? 1 : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);

    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);

    this.bloomPass.resolution.set(Math.max(1, w >> 1), Math.max(1, h >> 1));
  };

  public dispose(): void {
    this.finishStroke();
    cancelAnimationFrame(this.animFrameId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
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
    this.buildingBatches.dispose();
    this.propManager.dispose();
    this.controls.dispose();
    this.pixelatedPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}

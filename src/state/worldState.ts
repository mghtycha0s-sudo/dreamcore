import {
  getBuildingDefinition,
  getEffectiveFootprint,
  isKnownBuildingType,
  validDesign,
  PARK_QUEUE,
  benchRotation,
  isPathTile
} from '../engine/buildingRegistry';
import { hashCoords } from '../utils/prng';
import { POOL_TILE, SLIDE_CHANNEL, SLIDE_TUBE, isSlideTrack, slidePlacementProblem } from '../engine/slideNetwork';
import { COASTER_LOOP, COASTER_TRACK, coasterPlacementProblem, isCoasterTrack } from '../engine/coasterNetwork';
import { RAIL_STATION, RAIL_TRACK, isRailCrossing, railPlacementProblem } from '../engine/railNetwork';
import { DEFAULT_SHOP_VARIANT, SHOP_TYPE, isShopVariant, nextShopVariant, type ShopVariant } from '../engine/shopVariants';
import { DEFAULT_WORLD_PRESET, generateWorldMasks, isNaturalWaterAt, isUneditedLegacyPreset, isWorldPresetId,
  normalizeGeneratorSettings, presetTerraceAt, type WorldGeneratorSettings, type WorldPresetId } from './worldPresets';

export const GRID_SIZE = 40;
export const HALF_GRID = GRID_SIZE / 2; // 20 -> playable world spans [-20, +20]
export const STORAGE_KEY = 'dreamcore_haven_state_v1';
const ACTIVE_PRESET_KEY = 'dreamcore_active_preset_v1';
const storageKey = (preset: WorldPresetId) => preset === DEFAULT_WORLD_PRESET ? STORAGE_KEY : `${STORAGE_KEY}_${preset}`;

/** Buildable terraces: every level lifts a tile by TERRACE_STEP world units. */
export const TERRACE_STEP = 0.5;
export const MAX_TERRACE_LEVEL = 3;
/** Ground height of a dry tile on the given terrace level (meadow plateau = 0.22). */
export function terraceTopY(level: number): number {
  return 0.22 + level * TERRACE_STEP;
}

export type WaterCellType = 0 | 1 | 2; // 0 = dry, 1 = natural dream stream/basin, 2 = dug channel
export type ToolId = 'dig_canal' | 'demolish' | string;

export const BRUSH_TOOLS = ['dream_path', POOL_TILE, SLIDE_CHANNEL, SLIDE_TUBE, COASTER_TRACK, COASTER_LOOP, RAIL_TRACK, 'dig_canal', 'dream_grove', 'park_fence', 'park_queue', 'demolish', 'raise_terrace', 'lower_terrace'] as const;
export type BrushTool = typeof BRUSH_TOOLS[number];
export function isBrushTool(tool: ToolId | null): tool is BrushTool {
  return BRUSH_TOOLS.some(id => id === tool);
}

export interface PlacedBuilding {
  id: string;
  type: string;
  gridX: number;
  gridZ: number;
  rotation: number; // 0, 1, 2, 3 (multiples of 90 deg)
  level: number;
  seed: number;
  /** Mixed modules list their floor types from bottom to top. */
  storeys?: readonly string[];
  /** Shop styles are stored per floor; other floor types have a null entry. */
  shopVariants?: readonly (ShopVariant | null)[];
  /** Path tiles hidden under a park entrance until the gate is moved or removed. */
  coveredPaths?: readonly PlacedBuilding[];
  /** Times a house module's variant was changed: turns the colour of its whole ensemble on. */
  colorShift?: number;
  clockTowerHidden?: boolean;
  raisedStationClock?: boolean;
  /** Look picked in the build menu (`BuildingDefinition.designs`); kept when the colour changes. */
  design?: string;
  /** Optional designs above the ground floor. Missing entries use the classic module. */
  upperDesigns?: readonly (string | null)[];
}

/**
 * Wheels that were briefly their own building types before the build menu got
 * a design picker: they load as the Riesenrad with that design.
 */
const DESIGN_TYPE_ALIASES: Record<string, { type: string; design: string }> = {
  park_blossom_wheel: { type: 'park_ferris_wheel', design: 'blossom' },
  park_blossom_wheel_large: { type: 'park_ferris_wheel_large', design: 'blossom' },
  park_waterside_wheel: { type: 'park_ferris_wheel', design: 'arch' },
  park_waterside_wheel_large: { type: 'park_ferris_wheel_large', design: 'arch' }
};
/** Design ids that were renamed: the Ufer-Rad became the Bogenrad again. */
const DESIGN_ALIASES: Record<string, string> = { waterside: 'arch' };

/** Entrances that may stand on paths and keep them until moved or removed. */
export function isParkGateType(type: string): boolean {
  return type === 'park_gate' || type === 'park_entrance';
}

/** Gates, queue rails, benches and rails (level crossings): they keep the paths underneath in `coveredPaths`. */
function coversPaths(type: string): boolean {
  return isParkGateType(type) || type === PARK_QUEUE || type === 'park_bench' || type === RAIL_TRACK;
}

export function storeyType(building: PlacedBuilding, floor: number): string {
  return building.storeys?.[floor] ?? building.type;
}

export function shopVariantAt(building: PlacedBuilding, floor: number): ShopVariant {
  return building.shopVariants?.[floor] ?? DEFAULT_SHOP_VARIANT;
}

export function topShopFloor(building: PlacedBuilding): number {
  for (let floor = building.level - 1; floor >= 0; floor--) {
    if (storeyType(building, floor) === SHOP_TYPE) return floor;
  }
  return -1;
}

export interface AutoFloraData {
  id: string;
  gridX: number;
  gridZ: number;
  offsetX: number;
  offsetZ: number;
  seed: number;
  scale: number;
  kind: 'pine' | 'reed';
}

export interface AtmosphereState {
  timeOfDay: number; // Mood 0..1: 0 = Pastell-Morgen, 0.5 = Dämmerung, 1 = Tiefe Nacht
  windStrength: number; // 0..1 dream drift of fog & orbs
}

export interface WorldSnapshot {
  waterMask: WaterCellType[];
  /** Terrace level per tile (0 = meadow, up to MAX_TERRACE_LEVEL). Water is always 0. */
  levelMask: number[];
  buildings: PlacedBuilding[];
  autoFlora: AutoFloraData[];
}

export interface WorldData extends WorldSnapshot {
  atmosphere: AtmosphereState;
  generator?: WorldGeneratorSettings;
}

export interface PlacementCheckResult {
  valid: boolean;
  reason?: string;
  upgradeBuildingId?: string;
  replaceBuildingId?: string;
  suggestedRotation?: number;
}

export function gridToWorldCenter(
  gridX: number,
  gridZ: number,
  w = 1,
  d = 1
): { x: number; z: number } {
  return {
    x: gridX - HALF_GRID + w * 0.5,
    z: gridZ - HALF_GRID + d * 0.5
  };
}

export function worldToGrid(worldX: number, worldZ: number): { gridX: number; gridZ: number } {
  return {
    gridX: Math.floor(worldX + HALF_GRID),
    gridZ: Math.floor(worldZ + HALF_GRID)
  };
}

export function isInsideGrid(gridX: number, gridZ: number): boolean {
  return gridX >= 0 && gridX < GRID_SIZE && gridZ >= 0 && gridZ < GRID_SIZE;
}

export function cellIndex(gridX: number, gridZ: number): number {
  return gridZ * GRID_SIZE + gridX;
}

type WorldChangeListener = (event: {
  worldChanged?: boolean;
  terrainChanged: boolean;
  buildingsChanged: boolean;
  atmosphereChanged: boolean;
  addedBuildingIds?: string[];
  upgradedBuildingIds?: string[];
  cycledBuildingId?: string;
  addedFloraIds?: string[];
}) => void;

export class WorldStateManager {
  private state: WorldData;
  private presetId: WorldPresetId = DEFAULT_WORLD_PRESET;
  private worlds = new Map<WorldPresetId, WorldData>();
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners = new Set<WorldChangeListener>();
  private maxHistory = 40;

  constructor() {
    try {
      const preset = localStorage.getItem(ACTIVE_PRESET_KEY);
      if (isWorldPresetId(preset)) this.presetId = preset;
    } catch { /* use the default preset */ }
    this.state = this.createInitialWorld();
  }

  public getPreset(): WorldPresetId {
    return this.presetId;
  }

  public hasWorld(preset: WorldPresetId): boolean {
    return this.worlds.has(preset) || this.loadFromStorage(preset) !== null;
  }

  public switchPreset(preset: WorldPresetId): void {
    if (preset === this.presetId) return;
    const world = this.worlds.get(preset) ?? this.loadFromStorage(preset) ?? this.createPresetWorld(preset);
    this.openWorld(preset, world);
  }

  public createGeneratedWorld(settings: WorldGeneratorSettings): void {
    this.openWorld('custom', this.createEmptyWorld('custom', settings));
  }

  public exportWorld(): string {
    return JSON.stringify({ version: 1, presetId: this.presetId, world: this.state });
  }

  public readImport(text: string): { preset: WorldPresetId; world: WorldData } | null {
    try {
      const parsed = JSON.parse(text);
      if (parsed?.version !== undefined) {
        if (parsed.version !== 1 || !isWorldPresetId(parsed.presetId)) return null;
        const world = this.parseWorld(parsed.world);
        return world ? { preset: parsed.presetId, world } : null;
      }
      const world = this.parseWorld(parsed);
      return world ? { preset: DEFAULT_WORLD_PRESET, world } : null;
    } catch {
      return null;
    }
  }

  public importWorld(preset: WorldPresetId, world: WorldData): void {
    this.openWorld(preset, world);
  }

  private openWorld(preset: WorldPresetId, world: WorldData): void {
    this.saveToStorage();
    this.worlds.set(this.presetId, this.state);
    this.presetId = preset;
    this.state = world;
    this.worlds.set(preset, world);
    this.undoStack = [];
    this.redoStack = [];
    this.saveToStorage();
    try {
      localStorage.setItem(ACTIVE_PRESET_KEY, preset);
    } catch { /* the selected world stays available for this session */ }
    this.emit({ terrainChanged: true, buildingsChanged: true, atmosphereChanged: true, worldChanged: true });
  }

  public getData(): Readonly<WorldData> {
    return this.state;
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public subscribe(listener: WorldChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: Parameters<WorldChangeListener>[0]): void {
    for (const fn of this.listeners) {
      fn(event);
    }
  }

  private createNaturalWaterMask(preset: WorldPresetId): WaterCellType[] {
    const mask = new Array<WaterCellType>(GRID_SIZE * GRID_SIZE).fill(0);
    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const { x, z } = gridToWorldCenter(gx, gz, 1, 1);
        if (isNaturalWaterAt(x, z, preset)) mask[cellIndex(gx, gz)] = 1;
      }
    }
    return mask;
  }

  public createEmptyWorld(preset: WorldPresetId = DEFAULT_WORLD_PRESET, settings?: WorldGeneratorSettings): WorldData {
    const generator = preset === 'custom' ? normalizeGeneratorSettings(settings) : undefined;
    const makePresetMasks = () => {
      const waterMask = this.createNaturalWaterMask(preset);
      const levelMask = waterMask.map((wet, i) => {
        const { x, z } = gridToWorldCenter(i % GRID_SIZE, Math.floor(i / GRID_SIZE));
        return wet ? 0 : presetTerraceAt(x, z, preset);
      });
      return { waterMask, levelMask };
    };
    const world: WorldData = {
      ...(generator ? generateWorldMasks(generator, GRID_SIZE) : makePresetMasks()),
      generator,
      buildings: [],
      autoFlora: [],
      atmosphere: {
        timeOfDay: 0.5,
        windStrength: 0.4
      }
    };
    world.autoFlora = this.computeAutoFlora(world.waterMask, world.buildings);
    return world;
  }

  public createInitialWorld(): WorldData {
    // Load from localStorage if available; otherwise generate starter world
    const loaded = this.loadFromStorage();
    if (loaded) {
      return loaded;
    }
    return this.createPresetWorld(this.presetId);
  }

  private createPresetWorld(preset: WorldPresetId): WorldData {
    return preset === DEFAULT_WORLD_PRESET ? this.createStarterDiorama() : this.createEmptyWorld(preset, this.state?.generator);
  }

  public createStarterDiorama(): WorldData {
    const world = this.createEmptyWorld();

    // Terraces first, so every placement below is checked on its own level.
    const terrace = (x0: number, z0: number, x1: number, z1: number, level: number) => {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const i = cellIndex(x, z);
          if (isInsideGrid(x, z) && !world.waterMask[i]) world.levelMask[i] = Math.max(world.levelMask[i], level);
        }
      }
    };
    terrace(2, 1, 15, 10, 1); terrace(3, 1, 10, 7, 2); terrace(3, 1, 6, 4, 3);   // spire highlands
    terrace(3, 14, 8, 24, 1);                                                  // west village terrace
    terrace(31, 9, 38, 16, 1); terrace(34, 9, 38, 12, 2);                      // east pool terrace
    terrace(30, 26, 37, 34, 1); terrace(33, 28, 36, 32, 2);                    // south-east hill
    terrace(21, 0, 29, 6, 1); terrace(24, 0, 28, 4, 2);                        // north-east bluff

    // A stream springs on the highest terrace and falls level by level into the river.
    for (let x = 5; x <= 16; x++) world.waterMask[cellIndex(x, 2)] = 2;

    // Starter placements (only placed if building type is currently registered and valid)
    const tryStarterPlace = (type: string, gx: number, gz: number, rotation = 0, level = 1, seed = 1001) => {
      if (!isKnownBuildingType(type)) return;
      const check = this.validatePlacementInternal(world.waterMask, world.buildings, type, gx, gz, rotation, false, world.levelMask);
      if (check.valid && !check.upgradeBuildingId) {
        const building: PlacedBuilding = {
          id: `starter_${type}_${gx}_${gz}`,
          type,
          gridX: gx,
          gridZ: gz,
          rotation: check.suggestedRotation ?? rotation,
          level,
          seed
        };
        world.buildings.push(building);
        return building;
      }
    };
    const pathRun = (x0: number, z0: number, x1: number, z1: number) => {
      for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) {
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
          tryStarterPlace('dream_path', x, z, 0, 1, 5100 + x * 41 + z);
        }
      }
    };

    // Spire quarter in the back-left: a fused 2×2 mega spire framed by slender singles.
    for (const [x, z] of [[8, 5], [9, 5], [8, 6], [9, 6]]) tryStarterPlace('pink_spire', x, z, 0, 1, 7300 + x + z);
    tryStarterPlace('pink_spire', 5, 3, 0, 2, 7411);
    tryStarterPlace('pink_spire', 12, 3, 0, 1, 7422);
    tryStarterPlace('pink_spire', 4, 8, 0, 1, 7433);
    tryStarterPlace('pink_spire', 13, 8, 0, 2, 7444);
    tryStarterPlace('pink_spire', 26, 3, 0, 2, 7455);
    tryStarterPlace('pink_spire', 35, 11, 0, 1, 7466);

    // Monolith portals: one in the spire quarter, one against the eastern crags.
    tryStarterPlace('monolith_arch', 30, 7, 0, 1, 8101);
    tryStarterPlace('monolith_arch', 6, 12, 0, 1, 8102);

    // Pastel village: house modules fuse into stepped ensembles. Levels are storeys,
    // and one storey equals one terrace step, so the west block climbs the terrace.
    const houses: [number, number, number][] = [
      // West hillside block (x ≤ 8 stands on terrace level 1)
      [7, 15, 2], [8, 15, 2], [9, 15, 3], [10, 15, 2], [11, 15, 1],
      [7, 16, 1], [9, 16, 2], [10, 16, 1],
      // East villa stepping down towards the pool terrace
      [31, 19, 2], [32, 19, 3], [31, 20, 1], [32, 20, 2],
      // Row with a ground-floor arcade
      [21, 13, 1], [22, 13, 2], [23, 13, 1], [24, 13, 2], [25, 13, 1], [26, 13, 1],
      // Courtyard house around an empty court with a fountain (11, 22)
      [10, 21, 2], [11, 21, 2], [12, 21, 2], [10, 22, 1], [12, 22, 2], [10, 23, 1], [11, 23, 1], [12, 23, 1],
      // Town villa with a roof garden
      [19, 9, 2], [20, 9, 2], [19, 10, 2], [20, 10, 2],
      // Loose modules
      [12, 19, 2], [7, 19, 1], [9, 20, 1], [5, 17, 2], [14, 16, 1],
      [29, 22, 1], [34, 22, 2], [33, 17, 1], [28, 19, 1], [24, 9, 2]
    ];
    for (const [x, z, floors] of houses) tryStarterPlace('pastel_house', x, z, 0, floors, 6400 + x * 7 + z * 13);
    // A lone four-storey tower whose top floor hovers above a glowing seam
    tryStarterPlace('pastel_house', 18, 21, 0, 4, 9302);

    // Lilac paths and bridges across the stream.
    pathRun(11, 9, 11, 14);
    pathRun(6, 18, 18, 18);
    pathRun(14, 11, 15, 12);
    pathRun(22, 18, 30, 18);
    pathRun(30, 8, 30, 17);
    pathRun(19, 8, 29, 8);
    pathRun(12, 8, 16, 8);
    // Paths climbing the terraces (stairs appear where levels differ by one)
    pathRun(10, 4, 10, 8);
    pathRun(11, 8, 11, 8);
    pathRun(25, 3, 25, 7);
    pathRun(31, 15, 33, 15);
    for (const x of [19, 20, 21]) tryStarterPlace('dream_bridge', x, 18, 1, 1, 5900 + x);
    for (const x of [17, 18]) tryStarterPlace('dream_bridge', x, 8, 1, 1, 5950 + x);

    // Doors into elsewhere, standing alone in the meadow.
    tryStarterPlace('dream_door', 16, 21, 0, 1, 9201);
    tryStarterPlace('dream_door', 35, 26, 3, 1, 9202);
    tryStarterPlace('dream_door', 3, 5, 1, 1, 9203);

    // Floating orbs over land and water.
    for (const [x, z, seed] of [[10, 29, 9101], [14, 31, 9102], [24, 23, 9103], [28, 7, 9104],
      [11, 11, 9105], [36, 16, 9106], [6, 23, 9107], [18, 4, 9108], [16, 14, 9109]]) {
      tryStarterPlace('floating_orb', x, z, 0, 1, seed);
    }

    // Cypress groves as dark accents along the rim and the basin.
    for (const [x, z] of [[2, 2], [3, 2], [2, 3], [1, 12], [2, 13], [1, 14], [3, 22], [2, 24], [36, 3], [37, 4],
      [37, 5], [37, 29], [36, 30], [37, 31], [30, 35], [31, 36], [15, 36], [16, 37], [3, 26], [17, 27],
      [16, 24], [38, 14], [27, 13], [26, 28], [7, 36]]) {
      tryStarterPlace('dream_grove', x, z, 0, 1, 9500 + x * 37 + z);
    }

    // Liminal corners: a pool court, vending machines by the paths, stairs to nowhere,
    // a sunken pearl, blossom trees, floating rocks, a water column and piers.
    tryStarterPlace('dream_pool', 33, 13, 0, 1, 9701);
    tryStarterPlace('vending_machine', 17, 17, 0, 1, 9711);
    tryStarterPlace('vending_machine', 25, 17, 0, 1, 9712);
    tryStarterPlace('phone_booth', 13, 17, 0, 1, 9713);
    tryStarterPlace('handless_clock', 15, 17, 0, 1, 9714);
    tryStarterPlace('stair_tower', 21, 3, 0, 2, 9721);
    tryStarterPlace('stair_tower', 33, 30, 0, 1, 9722);
    tryStarterPlace('pearl_sphere', 21, 29, 0, 1, 9731);
    for (const [x, z, seed] of [[15, 15, 9741], [6, 16, 9742], [8, 21, 9743], [27, 20, 9744], [35, 19, 9745], [20, 24, 9746]]) {
      tryStarterPlace('blossom_tree', x, z, 0, 1, seed);
    }
    for (const [x, z, seed] of [[13, 30, 9751], [34, 33, 9752], [6, 6, 9753], [21, 35, 9754]]) {
      tryStarterPlace('floating_rock', x, z, 0, 1, seed);
    }
    tryStarterPlace('water_column', 8, 28, 0, 1, 9761);
    tryStarterPlace('water_column', 27, 26, 0, 1, 9762);
    tryStarterPlace('wooden_pier', 13, 27, 1, 1, 9771);
    tryStarterPlace('wooden_pier', 14, 28, 1, 1, 9772);

    // Liminal corners: a pool court, vending machines by the paths, stairs to nowhere,
    // a sunken pearl, blossom trees, floating rocks, a water column and piers.
    tryStarterPlace('dream_pool', 33, 13, 0, 1, 9701);
    tryStarterPlace('vending_machine', 17, 17, 0, 1, 9711);
    tryStarterPlace('vending_machine', 25, 17, 0, 1, 9712);
    tryStarterPlace('stair_tower', 21, 3, 0, 2, 9721);
    tryStarterPlace('stair_tower', 33, 30, 0, 1, 9722);
    tryStarterPlace('pearl_sphere', 21, 29, 0, 1, 9731);
    for (const [x, z, seed] of [[15, 15, 9741], [6, 16, 9742], [8, 21, 9743], [27, 20, 9744], [35, 19, 9745], [20, 24, 9746]]) {
      tryStarterPlace('blossom_tree', x, z, 0, 1, seed);
    }
    for (const [x, z, seed] of [[13, 30, 9751], [34, 33, 9752], [6, 6, 9753], [21, 35, 9754]]) {
      tryStarterPlace('floating_rock', x, z, 0, 1, seed);
    }
    tryStarterPlace('water_column', 8, 28, 0, 1, 9761);
    tryStarterPlace('water_column', 27, 26, 0, 1, 9762);
    tryStarterPlace('wooden_pier', 13, 27, 1, 1, 9771);
    tryStarterPlace('wooden_pier', 14, 28, 1, 1, 9772);

    // Two landmarks frame the path on either side of the river crossing.
    tryStarterPlace('lantern_pavilion', 15, 19, 0, 1, 9831);
    tryStarterPlace('moon_observatory', 22, 16, 0, 1, 9832);

    // Three storefronts share their ground floor, with a glass passage at the end.
    const cafe = tryStarterPlace(SHOP_TYPE, 26, 17, 0, 2, 9841);
    if (cafe) {
      cafe.storeys = [SHOP_TYPE, 'pastel_house'];
      cafe.shopVariants = ['cafe', null];
    }
    const florist = tryStarterPlace(SHOP_TYPE, 27, 17, 0, 1, 9842);
    if (florist) florist.shopVariants = ['florist'];
    const kiosk = tryStarterPlace(SHOP_TYPE, 28, 17, 0, 1, 9843);
    if (kiosk) kiosk.shopVariants = ['kiosk'];
    tryStarterPlace('glass_hall', 29, 17, 0, 1, 9844);

    world.autoFlora = this.computeAutoFlora(world.waterMask, world.buildings);
    return world;
  }

  private pushHistory(): void {
    const snap: WorldSnapshot = {
      waterMask: [...this.state.waterMask],
      levelMask: [...this.state.levelMask],
      buildings: this.state.buildings.map((b) => ({ ...b })),
      autoFlora: this.state.autoFlora.map((p) => ({ ...p }))
    };
    this.undoStack.push(JSON.stringify(snap));
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  public undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;

    const currentSnap: WorldSnapshot = {
      waterMask: [...this.state.waterMask],
      levelMask: [...this.state.levelMask],
      buildings: this.state.buildings.map((b) => ({ ...b })),
      autoFlora: this.state.autoFlora.map((p) => ({ ...p }))
    };
    this.redoStack.push(JSON.stringify(currentSnap));

    const parsed = JSON.parse(prev) as WorldSnapshot;
    this.state.waterMask = parsed.waterMask;
    this.state.levelMask = parsed.levelMask ?? new Array(GRID_SIZE * GRID_SIZE).fill(0);
    this.state.buildings = parsed.buildings.filter((b) => isKnownBuildingType(b.type));
    this.state.autoFlora = parsed.autoFlora;
    this.saveToStorage();
    this.emit({
      terrainChanged: true,
      buildingsChanged: true,
      atmosphereChanged: false
    });
    return true;
  }

  public redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;

    const currentSnap: WorldSnapshot = {
      waterMask: [...this.state.waterMask],
      levelMask: [...this.state.levelMask],
      buildings: this.state.buildings.map((b) => ({ ...b })),
      autoFlora: this.state.autoFlora.map((p) => ({ ...p }))
    };
    this.undoStack.push(JSON.stringify(currentSnap));

    const parsed = JSON.parse(next) as WorldSnapshot;
    this.state.waterMask = parsed.waterMask;
    this.state.levelMask = parsed.levelMask ?? new Array(GRID_SIZE * GRID_SIZE).fill(0);
    this.state.buildings = parsed.buildings.filter((b) => isKnownBuildingType(b.type));
    this.state.autoFlora = parsed.autoFlora;
    this.saveToStorage();
    this.emit({
      terrainChanged: true,
      buildingsChanged: true,
      atmosphereChanged: false
    });
    return true;
  }

  public resetToStarter(): void {
    this.pushHistory();
    const currentAtmo = { ...this.state.atmosphere };
    const fresh = this.createPresetWorld(this.presetId);
    this.state.waterMask = fresh.waterMask;
    this.state.levelMask = fresh.levelMask;
    this.state.buildings = fresh.buildings;
    this.state.autoFlora = fresh.autoFlora;
    this.state.atmosphere = currentAtmo;
    this.saveToStorage();
    this.emit({
      terrainChanged: true,
      buildingsChanged: true,
      atmosphereChanged: false
    });
  }

  /** persist = false for continuous animation (the mood cycle); save once when it stops. */
  public setAtmosphere(partial: Partial<AtmosphereState>, persist = true): void {
    if (partial.timeOfDay !== undefined) {
      this.state.atmosphere.timeOfDay = Math.max(0, Math.min(1, partial.timeOfDay));
    }
    if (partial.windStrength !== undefined) {
      this.state.atmosphere.windStrength = Math.max(0, Math.min(1, partial.windStrength));
    }
    if (persist) this.saveToStorage();
    this.emit({
      terrainChanged: false,
      buildingsChanged: false,
      atmosphereChanged: true
    });
  }

  public buildOccupancySet(buildings: PlacedBuilding[] = this.state.buildings): Map<number, PlacedBuilding> {
    const map = new Map<number, PlacedBuilding>();
    for (const b of buildings) {
      const def = getBuildingDefinition(b.type);
      if (!def) continue;
      const fp = getEffectiveFootprint(def, b.rotation);
      for (let dz = 0; dz < fp.d; dz++) {
        for (let dx = 0; dx < fp.w; dx++) {
          const gx = b.gridX + dx;
          const gz = b.gridZ + dz;
          if (isInsideGrid(gx, gz)) {
            map.set(cellIndex(gx, gz), b);
          }
        }
      }
    }
    return map;
  }

  public getBuildingAt(gridX: number, gridZ: number): PlacedBuilding | undefined {
    if (!isInsideGrid(gridX, gridZ)) return undefined;
    return this.buildOccupancySet().get(cellIndex(gridX, gridZ));
  }

  public validatePlacement(
    type: string,
    gridX: number,
    gridZ: number,
    rotation: number,
    ignoreBuildingId?: string
  ): PlacementCheckResult {
    let filteredBuildings = ignoreBuildingId
      ? this.state.buildings.filter((b) => b.id !== ignoreBuildingId)
      : this.state.buildings;
    // Whatever is being moved leaves its own path behind, which it may use again
    const moved = ignoreBuildingId ? this.state.buildings.find((b) => b.id === ignoreBuildingId) : undefined;
    if (moved?.coveredPaths) {
      filteredBuildings = [...filteredBuildings, ...moved.coveredPaths];
    }
    return this.validatePlacementInternal(
      this.state.waterMask,
      filteredBuildings,
      type,
      gridX,
      gridZ,
      rotation,
      Boolean(ignoreBuildingId)
    );
  }

  public toggleStationClock(id: string, allowRaised = false): void {
    const b = this.state.buildings.find(item => item.id === id && item.type === RAIL_STATION);
    if (!b) return;
    this.pushHistory();
    // The original tower keeps its two states. Surreal stations cycle through
    // the existing low clock, the higher clock and an empty roof.
    if (allowRaised && !b.clockTowerHidden && !b.raisedStationClock) {
      b.raisedStationClock = true;
    } else {
      b.clockTowerHidden = !b.clockTowerHidden;
      if (allowRaised) b.raisedStationClock = false;
    }
    this.saveToStorage();
    this.emit({ terrainChanged: false, buildingsChanged: true, atmosphereChanged: false, cycledBuildingId: id });
  }

  public cycleVariant(id: string): boolean {
    const b = this.state.buildings.find(item => item.id === id);
    if (!b) return false;
    const shopFloor = topShopFloor(b);
    if (shopFloor < 0 && !getBuildingDefinition(b.type)?.supportsVariantCycle) return false;
    this.pushHistory();
    if (shopFloor >= 0) {
      b.shopVariants = Array.from({ length: b.level }, (_, floor) => floor === shopFloor
        ? nextShopVariant(shopVariantAt(b, floor)) : b.shopVariants?.[floor] ?? null);
    } else {
      b.seed += 1;
      // A house's colour belongs to its whole ensemble: turn that on as well
      if (getBuildingDefinition(b.type)?.stackable) b.colorShift = (b.colorShift ?? 0) + 1;
    }
    this.saveToStorage();
    this.emit({ terrainChanged: false, buildingsChanged: true, atmosphereChanged: false, cycledBuildingId: id });
    return true;
  }

  public canMoveBuilding(
    buildingId: string,
    newGridX: number,
    newGridZ: number,
    newRotation: number
  ): PlacementCheckResult {
    const b = this.state.buildings.find((item) => item.id === buildingId);
    if (!b) return { valid: false, reason: 'Bauwerk nicht gefunden' };
    return this.validatePlacement(b.type, newGridX, newGridZ, newRotation, buildingId);
  }

  public moveBuilding(
    buildingId: string,
    newGridX: number,
    newGridZ: number,
    newRotation: number
  ): PlacedBuilding | null {
    const target = this.state.buildings.find((item) => item.id === buildingId);
    if (!target) return null;

    const check = this.canMoveBuilding(buildingId, newGridX, newGridZ, newRotation);
    if (!check.valid) return null;

    const finalRot = check.suggestedRotation ?? (((newRotation % 4) + 4) % 4);
    if (
      target.gridX === newGridX &&
      target.gridZ === newGridZ &&
      target.rotation === finalRot
    ) {
      return { ...target };
    }

    this.pushHistory();
    if (target.coveredPaths) this.state.buildings.push(...target.coveredPaths);
    target.gridX = newGridX;
    target.gridZ = newGridZ;
    target.rotation = finalRot;
    this.coverGatePaths(target);

    const def = getBuildingDefinition(target.type);
    this.state.autoFlora = this.computeAutoFlora(this.state.waterMask, this.state.buildings);
    this.saveToStorage();
    this.emit({
      terrainChanged: Boolean(def?.providesMoisture),
      buildingsChanged: true,
      atmosphereChanged: false,
      addedBuildingIds: [target.id]
    });

    return { ...target };
  }

  private validatePlacementInternal(
    waterMask: WaterCellType[],
    buildings: PlacedBuilding[],
    type: string,
    gridX: number,
    gridZ: number,
    rotation: number,
    skipUpgradeCheck = false,
    levelMask: number[] = this.state.levelMask
  ): PlacementCheckResult {
    const def = getBuildingDefinition(type);
    if (!def) {
      return { valid: false, reason: 'Unbekanntes Bauwerk' };
    }

    const occ = this.buildOccupancySet(buildings);

    const fp = getEffectiveFootprint(def, rotation);

    // Compatible modules share a footprint, while other upgrades require the same type.
    if (!skipUpgradeCheck) {
      for (let dz = 0; dz < fp.d; dz++) {
        for (let dx = 0; dx < fp.w; dx++) {
          const tx = gridX + dx;
          const tz = gridZ + dz;
          if (isInsideGrid(tx, tz)) {
            const existing = occ.get(cellIndex(tx, tz));
            if (existing && existing.type !== type && ((isSlideTrack(existing.type) && isSlideTrack(type)) ||
              (isCoasterTrack(existing.type) && isCoasterTrack(type)))) {
              return { valid: true, replaceBuildingId: existing.id };
            }
            const base = existing && getBuildingDefinition(existing.type);
            if (existing && base && (existing.type === type || (def.stackable && base.stackable)) &&
              existing.level < Math.min(base.maxLevel, def.maxLevel)) {
              return {
                valid: true,
                upgradeBuildingId: existing.id
              };
            }
          }
        }
      }
    }

    // Ensure entire footprint is inside 40x40 grid and unoccupied
    for (let dz = 0; dz < fp.d; dz++) {
      for (let dx = 0; dx < fp.w; dx++) {
        const tx = gridX + dx;
        const tz = gridZ + dz;
        if (!isInsideGrid(tx, tz)) {
          return { valid: false, reason: 'Außerhalb des Baurasters' };
        }
        const existing = occ.get(cellIndex(tx, tz));
        // A path over a plain rail makes a level crossing, as a rail over a path does
        const crossing = type === 'dream_path' && existing?.type === RAIL_TRACK && !existing.coveredPaths?.length;
        if (existing && !crossing && !(coversPaths(type) && existing.type === 'dream_path')) {
          if (type === RAIL_STATION && existing.type === 'dream_path') {
            return { valid: false, reason: 'Bahnhöfe stehen nicht auf Wegen – nur Gleise können einen Weg als Bahnübergang kreuzen' };
          }
          if (type === 'dream_path' && existing.type === RAIL_STATION) {
            return { valid: false, reason: 'Im Bahnhof liegt kein Weg – nur Gleise können einen Weg als Bahnübergang kreuzen' };
          }
          return { valid: false, reason: 'Bereits bebaut' };
        }
        if (type === PARK_QUEUE && !existing) {
          return { valid: false, reason: 'Nur auf Traum-Pfaden – erst den Weg ziehen' };
        }
        if (levelMask[cellIndex(tx, tz)] !== levelMask[cellIndex(gridX, gridZ)]) {
          return { valid: false, reason: 'Muss ganz auf einer Terrassen-Ebene stehen' };
        }
      }
    }

    const slideProblem = slidePlacementProblem(type, gridX, gridZ, ((rotation % 4) + 4) % 4, occ, { cellIndex, isInsideGrid });
    if (slideProblem) return { valid: false, reason: slideProblem };
    const coasterProblem = coasterPlacementProblem(type, gridX, gridZ, ((rotation % 4) + 4) % 4, occ, { cellIndex, isInsideGrid });
    if (coasterProblem) return { valid: false, reason: coasterProblem };
    const railProblem = railPlacementProblem(type, gridX, gridZ, ((rotation % 4) + 4) % 4, occ, { cellIndex, isInsideGrid });
    if (railProblem) return { valid: false, reason: railProblem };

    if (def.placementRule === 'land') {
      for (let dz = 0; dz < fp.d; dz++) {
        for (let dx = 0; dx < fp.w; dx++) {
          if (waterMask[cellIndex(gridX + dx, gridZ + dz)] > 0) {
            return { valid: false, reason: 'Benötigt trockenes Land' };
          }
        }
      }
      // A bench on a path turns its back to an edge nobody walks through
      if (type === 'park_bench' && occ.get(cellIndex(gridX, gridZ))?.type === 'dream_path') {
        let pathSides = 0;
        [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dz], side) => {
          const x = gridX + dx, z = gridZ + dz;
          if (isInsideGrid(x, z) && isPathTile(occ.get(cellIndex(x, z))) &&
            Math.abs(levelMask[cellIndex(x, z)] - levelMask[cellIndex(gridX, gridZ)]) <= 1) pathSides |= 1 << side;
        });
        return { valid: true, suggestedRotation: benchRotation(((rotation % 4) + 4) % 4, pathSides) };
      }
      return { valid: true };
    }

    if (def.placementRule === 'water') {
      for (let dz = 0; dz < fp.d; dz++) {
        for (let dx = 0; dx < fp.w; dx++) {
          if (waterMask[cellIndex(gridX + dx, gridZ + dz)] === 0) {
            return { valid: false, reason: 'Muss auf Wasser platziert werden' };
          }
        }
      }

      let suggestedRotation: number | undefined;
      if (def.autoSpanBanks && fp.w === 1 && fp.d === 1) {
        const zBanksDry =
          (isInsideGrid(gridX, gridZ - 1) && waterMask[cellIndex(gridX, gridZ - 1)] === 0) ||
          (isInsideGrid(gridX, gridZ + 1) && waterMask[cellIndex(gridX, gridZ + 1)] === 0);
        const xBanksDry =
          (isInsideGrid(gridX - 1, gridZ) && waterMask[cellIndex(gridX - 1, gridZ)] === 0) ||
          (isInsideGrid(gridX + 1, gridZ) && waterMask[cellIndex(gridX + 1, gridZ)] === 0);
        const normR = ((rotation % 4) + 4) % 4;
        if (normR % 2 === 0 && !zBanksDry && xBanksDry) {
          suggestedRotation = 1;
        } else if (normR % 2 === 1 && !xBanksDry && zBanksDry) {
          suggestedRotation = 0;
        }
      }

      return { valid: true, suggestedRotation };
    }

    if (def.placementRule === 'any') {
      // Floating structures hover equally above meadows and still water.
      return { valid: true };
    }

    if (def.placementRule === 'shore') {
      // All footprint tiles must be dry land
      for (let dz = 0; dz < fp.d; dz++) {
        for (let dx = 0; dx < fp.w; dx++) {
          if (waterMask[cellIndex(gridX + dx, gridZ + dz)] > 0) {
            return { valid: false, reason: 'Fundament muss am trockenen Ufer liegen' };
          }
        }
      }

      // At least one orthogonal neighbor of the footprint must be water
      // Direction indices match a pier pointing to -X at r=0:
      // 0: -X, 1: -Z, 2: +X, 3: +Z
      let touchesWater = false;
      const waterDirVotes = [0, 0, 0, 0];

      for (let dz = 0; dz < fp.d; dz++) {
        for (let dx = 0; dx < fp.w; dx++) {
          const tx = gridX + dx;
          const tz = gridZ + dz;
          const neighbors: Array<[number, number, number]> = [
            [tx - 1, tz, 0],
            [tx, tz - 1, 1],
            [tx + 1, tz, 2],
            [tx, tz + 1, 3]
          ];
          for (const [nx, nz, dirIdx] of neighbors) {
            if (isInsideGrid(nx, nz) && waterMask[cellIndex(nx, nz)] > 0) {
              touchesWater = true;
              waterDirVotes[dirIdx]++;
            }
          }
        }
      }

      if (!touchesWater) {
        return { valid: false, reason: 'Muss direkt ans Wasser angrenzen' };
      }

      let suggestedRotation: number | undefined;
      if (def.autoOrientToWater) {
        const normR = ((rotation % 4) + 4) % 4;
        const sameFootprintDirs = normR % 2 === 0 ? [0, 2] : [1, 3];
        const [dA, dB] = sameFootprintDirs;
        if (waterDirVotes[dA] > 0 || waterDirVotes[dB] > 0) {
          suggestedRotation = waterDirVotes[dA] >= waterDirVotes[dB] ? dA : dB;
        }
      }

      return { valid: true, suggestedRotation };
    }

    return { valid: false };
  }

  public canDigCanal(gridX: number, gridZ: number): boolean {
    if (!isInsideGrid(gridX, gridZ)) return false;
    if (this.state.waterMask[cellIndex(gridX, gridZ)] > 0) return false;
    if (this.getBuildingAt(gridX, gridZ)) return false;
    return true;
  }

  public getLevelAt(gridX: number, gridZ: number): number {
    return isInsideGrid(gridX, gridZ) ? this.state.levelMask[cellIndex(gridX, gridZ)] : 0;
  }

  /** Terraces can only be shaped on free, dry tiles. */
  public canShapeTerrace(gridX: number, gridZ: number, dir: 1 | -1): boolean {
    if (!isInsideGrid(gridX, gridZ)) return false;
    const idx = cellIndex(gridX, gridZ);
    if (this.state.waterMask[idx] > 0 || this.getBuildingAt(gridX, gridZ)) return false;
    const next = this.state.levelMask[idx] + dir;
    return next >= 0 && next <= MAX_TERRACE_LEVEL;
  }

  public shapeTerrace(gridX: number, gridZ: number, dir: 1 | -1, recordHistory = true): boolean {
    if (!this.canShapeTerrace(gridX, gridZ, dir)) return false;
    if (recordHistory) this.pushHistory();
    this.state.levelMask[cellIndex(gridX, gridZ)] += dir;
    this.finishTileEdit(true);
    return true;
  }

  public canDemolish(gridX: number, gridZ: number): boolean {
    if (!isInsideGrid(gridX, gridZ)) return false;
    if (this.getBuildingAt(gridX, gridZ)) return true;
    if (this.state.waterMask[cellIndex(gridX, gridZ)] === 2) return true;
    return false;
  }

  // Multiple crossed tiles in one pointer sample share flora, storage and scene updates.
  private pendingPaint: { terrain: boolean; added: string[] } | null = null;

  /** `pathOnly`: demolishing a level crossing takes away the path and leaves the rail (otherwise the rail goes first). */
  public paintTiles(tool: BrushTool, cells: { gx: number; gz: number }[], rotation: number,
    recordHistory: boolean, pathOnly = false): { gx: number; gz: number }[] {
    const painted: typeof cells = [];
    const changes = { terrain: false, added: [] as string[] };
    this.pendingPaint = changes;
    try {
      for (const cell of cells) {
        const { gx, gz } = cell;
        const record = recordHistory && painted.length === 0;
        const result = tool === 'dig_canal' ? this.digCanal(gx, gz, record)
          : tool === 'demolish' ? this.demolishAt(gx, gz, record, pathOnly)
          : tool === 'raise_terrace' ? this.shapeTerrace(gx, gz, 1, record)
          : tool === 'lower_terrace' ? this.shapeTerrace(gx, gz, -1, record)
          : this.placeOrUpgradeBuilding(tool, gx, gz, rotation, record);
        if (result) painted.push(cell);
      }
    } finally {
      this.pendingPaint = null;
      if (painted.length) this.finishTileEdit(changes.terrain, changes.added);
    }
    return painted;
  }

  private finishTileEdit(terrainChanged: boolean, addedBuildingIds: string[] = []): void {
    if (this.pendingPaint) {
      this.pendingPaint.terrain ||= terrainChanged;
      this.pendingPaint.added.push(...addedBuildingIds);
      return;
    }
    const previous = new Set(this.state.autoFlora.map(p => p.id));
    this.state.autoFlora = this.computeAutoFlora(this.state.waterMask, this.state.buildings);
    const addedFloraIds = this.state.autoFlora.filter(p => !previous.has(p.id)).map(p => p.id);
    this.saveToStorage();
    this.emit({ terrainChanged, buildingsChanged: true, atmosphereChanged: false, addedBuildingIds, addedFloraIds });
  }

  public digCanal(gridX: number, gridZ: number, recordHistory = true): boolean {
    if (!this.canDigCanal(gridX, gridZ)) return false;
    if (recordHistory) this.pushHistory();

    this.state.waterMask[cellIndex(gridX, gridZ)] = 2;
    this.finishTileEdit(true);
    return true;
  }

  public demolishAt(gridX: number, gridZ: number, recordHistory = true, pathOnly = false): 'building' | 'canal' | false {
    if (!isInsideGrid(gridX, gridZ)) return false;
    const existing = this.getBuildingAt(gridX, gridZ);
    if (existing) {
      if (recordHistory) this.pushHistory();
      const stored = this.state.buildings.find(b => b.id === existing.id);
      if (pathOnly && stored && isRailCrossing(stored)) {
        stored.coveredPaths = undefined;
        this.finishTileEdit(false);
        return 'building';
      }
      if (stored && stored.level > 1 && getBuildingDefinition(stored.type)?.stackable) {
        // Stacked modules lose their top storey first.
        stored.level -= 1;
        if (stored.upperDesigns) {
          const upper = stored.upperDesigns.slice(0, stored.level - 1);
          stored.upperDesigns = upper.some(Boolean) ? upper : undefined;
        }
        if (stored.storeys) {
          const remaining = stored.storeys.slice(0, stored.level);
          stored.storeys = remaining.some(type => type !== stored.type) ? remaining : undefined;
        }
        if (stored.shopVariants) {
          const variants = stored.shopVariants.slice(0, stored.level);
          stored.shopVariants = variants.some(Boolean) ? variants : undefined;
        }
        this.finishTileEdit(false);
        return 'building';
      }
      this.state.buildings = this.state.buildings.filter((b) => b.id !== existing.id);
      if (stored?.coveredPaths) this.state.buildings.push(...stored.coveredPaths);
      this.finishTileEdit(true);
      return 'building';
    }

    const idx = cellIndex(gridX, gridZ);
    if (this.state.waterMask[idx] === 2) {
      if (recordHistory) this.pushHistory();
      this.state.waterMask[idx] = 0;

      // Also clean up any water-only buildings (e.g. bridges) that lost water underneath
      this.state.buildings = this.state.buildings.filter((b) => {
        const def = getBuildingDefinition(b.type);
        if (!def || def.placementRule !== 'water') return true;
        const fp = getEffectiveFootprint(def, b.rotation);
        for (let dz = 0; dz < fp.d; dz++) {
          for (let dx = 0; dx < fp.w; dx++) {
            if (this.state.waterMask[cellIndex(b.gridX + dx, b.gridZ + dz)] === 0) {
              return false;
            }
          }
        }
        return true;
      });

      this.finishTileEdit(true);
      return 'canal';
    }

    return false;
  }

  public placeOrUpgradeBuilding(
    type: string,
    gridX: number,
    gridZ: number,
    rotation: number,
    recordHistory = true,
    variant?: ShopVariant,
    design?: string
  ): { action: 'placed' | 'upgraded'; building: PlacedBuilding } | null {
    const check = this.validatePlacement(type, gridX, gridZ, rotation);
    if (!check.valid) return null;

    const def = getBuildingDefinition(type);
    if (!def) return null;

    if (recordHistory) this.pushHistory();

    const changedId = check.replaceBuildingId ?? check.upgradeBuildingId;
    if (changedId) {
      const target = this.state.buildings.find((b) => b.id === changedId);
      if (!target) return null;
      if (check.replaceBuildingId) {
        target.type = type;
      } else {
        if (def.stackable && (target.storeys || type !== target.type)) {
          target.storeys = [...Array.from({ length: target.level }, (_, i) => storeyType(target, i)), type];
        }
        const chosen = def.stackable && def.designs ? validDesign(type, design) : undefined;
        if (chosen && chosen !== def.designs?.[0].id) {
          target.upperDesigns = Array.from({ length: target.level }, (_, i) =>
            i === target.level - 1 ? chosen : target.upperDesigns?.[i] ?? null);
        }
        if (type === SHOP_TYPE) {
          const below = Array.from({ length: target.level }, (_, floor) => target.shopVariants?.[floor] ?? null);
          target.shopVariants = [...below, variant ?? DEFAULT_SHOP_VARIANT];
        }
        target.level = Math.min(def.maxLevel, target.level + 1);
      }
      if (this.pendingPaint) {
        this.finishTileEdit(Boolean(def.providesMoisture));
      } else {
        this.saveToStorage();
        this.emit({
          terrainChanged: Boolean(def.providesMoisture),
          buildingsChanged: true,
          atmosphereChanged: false,
          upgradedBuildingIds: [target.id]
        });
      }
      return { action: 'upgraded', building: { ...target } };
    }

    const finalRotation = check.suggestedRotation ?? (((rotation % 4) + 4) % 4);
    const seed = hashCoords(gridX, gridZ, Math.floor(Math.random() * 100000));
    const newBuilding: PlacedBuilding = {
      id: `bld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      type,
      gridX,
      gridZ,
      rotation: finalRotation,
      level: 1,
      seed,
      shopVariants: type === SHOP_TYPE ? [variant ?? DEFAULT_SHOP_VARIANT] : undefined,
      design: def.designs ? validDesign(type, design) ?? def.designs[0].id : undefined
    };

    // A path drawn over a rail goes under it: the rail turns into a level crossing
    const rail = type === 'dream_path'
      ? this.state.buildings.find(b => b.type === RAIL_TRACK && b.gridX === gridX && b.gridZ === gridZ) : undefined;
    if (rail) {
      rail.coveredPaths = [newBuilding];
      this.finishTileEdit(false, []);
      return { action: 'placed', building: { ...rail } };
    }
    this.coverGatePaths(newBuilding);
    this.state.buildings.push(newBuilding);
    this.finishTileEdit(Boolean(def.providesMoisture), [newBuilding.id]);
    return { action: 'placed', building: { ...newBuilding } };
  }

  private coverGatePaths(gate: PlacedBuilding): void {
    if (!coversPaths(gate.type)) return;
    const { w, d } = getEffectiveFootprint(getBuildingDefinition(gate.type)!, gate.rotation);
    const paths = this.state.buildings.filter(b => b.type === 'dream_path' &&
      b.gridX >= gate.gridX && b.gridX < gate.gridX + w && b.gridZ >= gate.gridZ && b.gridZ < gate.gridZ + d);
    gate.coveredPaths = paths.length ? paths : undefined;
    if (paths.length) this.state.buildings = this.state.buildings.filter(b => !paths.includes(b));
  }

  private computeAutoFlora(
    waterMask: WaterCellType[],
    buildings: PlacedBuilding[]
  ): AutoFloraData[] {
    const occ = this.buildOccupancySet(buildings);
    const result: AutoFloraData[] = [];

    for (let gz = 1; gz < GRID_SIZE - 1; gz++) {
      for (let gx = 1; gx < GRID_SIZE - 1; gx++) {
        const idx = cellIndex(gx, gz);
        if (waterMask[idx] > 0) continue; // Only on dry land
        if (occ.has(idx)) continue; // Never inside building footprints

        // Find minimum Chebyshev/Manhattan distance to water within 2 tiles
        let minDistSq = 99;
        for (let dz = -2; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = gx + dx;
            const nz = gz + dz;
            if (isInsideGrid(nx, nz) && waterMask[cellIndex(nx, nz)] > 0) {
              const d2 = dx * dx + dz * dz;
              if (d2 < minDistSq) minDistSq = d2;
            }
          }
        }

        if (minDistSq > 5) continue;

        const h = hashCoords(gx, gz, 7717);
        const chance = (h & 0xffff) / 0xffff;

        // Soft shoreline grass belt right on the immediate water edge
        if (minDistSq === 1 && chance < 0.58) {
          const ox = (((h >>> 8) & 0xff) / 255 - 0.5) * 0.42;
          const oz = (((h >>> 16) & 0xff) / 255 - 0.5) * 0.42;
          result.push({
            id: `reed_${gx}_${gz}`,
            gridX: gx,
            gridZ: gz,
            offsetX: ox,
            offsetZ: oz,
            seed: h,
            scale: 0.9 + chance * 0.45,
            kind: 'reed'
          });
        } else if (minDistSq <= 5 && chance > 0.72 && chance < 0.92) {
          // Sparse dark shore pines
          const ox = (((h >>> 8) & 0xff) / 255 - 0.5) * 0.38;
          const oz = (((h >>> 16) & 0xff) / 255 - 0.5) * 0.38;
          result.push({
            id: `pine_${gx}_${gz}`,
            gridX: gx,
            gridZ: gz,
            offsetX: ox,
            offsetZ: oz,
            seed: h ^ 0x55aa,
            scale: 0.68 + ((h & 0xff) / 255) * 0.36,
            kind: 'pine'
          });
        }
      }
    }

    return result;
  }

  public saveToStorage(): void {
    try {
      const payload: WorldData = {
        waterMask: this.state.waterMask,
        levelMask: this.state.levelMask,
        buildings: this.state.buildings,
        autoFlora: this.state.autoFlora,
        atmosphere: this.state.atmosphere,
        generator: this.state.generator
      };
      localStorage.setItem(storageKey(this.presetId), JSON.stringify(payload));
    } catch {
      // Ignore storage quota / private mode errors gracefully
    }
  }

  public loadFromStorage(preset: WorldPresetId = this.presetId): WorldData | null {
    try {
      const raw = localStorage.getItem(storageKey(preset));
      const world = raw ? this.parseWorld(JSON.parse(raw)) : null;
      if (world && !world.buildings.length && isUneditedLegacyPreset(preset, GRID_SIZE, world.waterMask, world.levelMask)) {
        return { ...this.createPresetWorld(preset), atmosphere: world.atmosphere };
      }
      return world;
    } catch {
      return null;
    }
  }

  private parseWorld(value: unknown): WorldData | null {
      const parsed = value as Partial<WorldData> | null;
      if (
        !parsed ||
        !Array.isArray(parsed.waterMask) ||
        parsed.waterMask.length !== GRID_SIZE * GRID_SIZE ||
        !Array.isArray(parsed.buildings)
      ) {
        return null;
      }

      const waterMask = parsed.waterMask.map((v) =>
        v === 1 || v === 2 ? v : 0
      ) as WaterCellType[];

      // Defensively ignore unknown building types for forward compatibility
      const validBuildings: PlacedBuilding[] = [];
      for (const b of parsed.buildings) {
        const alias = b && typeof b.type === 'string' ? DESIGN_TYPE_ALIASES[b.type] : undefined;
        if (alias) {
          b.type = alias.type;
          b.design = alias.design;
        }
        if (b && typeof b.design === 'string' && DESIGN_ALIASES[b.design]) b.design = DESIGN_ALIASES[b.design];
        if (
          b &&
          typeof b.id === 'string' &&
          typeof b.type === 'string' &&
          isKnownBuildingType(b.type) &&
          Number.isFinite(b.gridX) &&
          Number.isFinite(b.gridZ)
        ) {
          const def = getBuildingDefinition(b.type)!;
          const level = Math.max(1, Math.min(def.maxLevel, Math.floor(b.level || 1)));
          const rotation = ((Math.floor(b.rotation || 0) % 4) + 4) % 4;
          const { w, d } = getEffectiveFootprint(def, rotation);
          const gridX = Math.floor(b.gridX), gridZ = Math.floor(b.gridZ);
          if (!isInsideGrid(gridX, gridZ) || !isInsideGrid(gridX + w - 1, gridZ + d - 1)) continue;
          const coveredPaths = coversPaths(b.type) && Array.isArray(b.coveredPaths)
            ? b.coveredPaths.filter(path => path?.type === 'dream_path' && typeof path.id === 'string' &&
              Number.isInteger(path.gridX) && Number.isInteger(path.gridZ) &&
              path.gridX >= gridX && path.gridX < gridX + w && path.gridZ >= gridZ && path.gridZ < gridZ + d)
            : undefined;
          const storeys = def.stackable && Array.isArray(b.storeys)
            ? Array.from({ length: level }, (_, index) => {
              const type = b.storeys?.[index];
              return index > 0 && typeof type === 'string' && getBuildingDefinition(type)?.stackable ? type : b.type;
            })
            : undefined;
          const upperDesigns = def.stackable && Array.isArray(b.upperDesigns)
            ? Array.from({ length: level - 1 }, (_, i) =>
                validDesign(storeys?.[i + 1] ?? b.type, b.upperDesigns?.[i]) ?? null)
            : undefined;
          const shopVariants = def.stackable && Array.isArray(b.shopVariants)
            ? Array.from({ length: level }, (_, floor) => {
                const variant = b.shopVariants?.[floor];
                return (storeys?.[floor] ?? b.type) === SHOP_TYPE && isShopVariant(variant) ? variant : null;
              })
            : undefined;
          validBuildings.push({
            id: b.id,
            type: b.type,
            gridX,
            gridZ,
            rotation,
            level,
            seed: typeof b.seed === 'number' ? b.seed : 12345,
            storeys: storeys?.some(type => type !== b.type) ? storeys : undefined,
            upperDesigns: upperDesigns?.some(Boolean) ? upperDesigns : undefined,
            shopVariants: shopVariants?.some(Boolean) ? shopVariants : undefined,
            coveredPaths: coveredPaths?.length ? coveredPaths : undefined,
            colorShift: typeof b.colorShift === 'number' && b.colorShift > 0 ? Math.floor(b.colorShift) : undefined,
            clockTowerHidden: b.type === RAIL_STATION && b.clockTowerHidden === true ? true : undefined,
            raisedStationClock: b.type === RAIL_STATION && b.raisedStationClock === true ? true : undefined,
            design: validDesign(b.type, b.design)
          });
        }
      }

      const atmosphere: AtmosphereState = {
        timeOfDay:
          typeof parsed.atmosphere?.timeOfDay === 'number'
            ? Math.max(0, Math.min(1, parsed.atmosphere.timeOfDay))
            : 0.5,
        windStrength:
          typeof parsed.atmosphere?.windStrength === 'number'
            ? Math.max(0, Math.min(1, parsed.atmosphere.windStrength))
            : 0.4
      };

      const levelMask = Array.isArray(parsed.levelMask) && parsed.levelMask.length === GRID_SIZE * GRID_SIZE
        ? parsed.levelMask.map((v) => Math.max(0, Math.min(MAX_TERRACE_LEVEL, Math.floor(Number(v) || 0))))
        : new Array(GRID_SIZE * GRID_SIZE).fill(0);

      const autoFlora = this.computeAutoFlora(waterMask, validBuildings);
      return {
        waterMask,
        levelMask,
        buildings: validBuildings,
        autoFlora,
        atmosphere,
        generator: parsed.generator ? normalizeGeneratorSettings(parsed.generator) : undefined
      };
  }
}

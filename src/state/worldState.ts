import {
  getBuildingDefinition,
  getEffectiveFootprint,
  isKnownBuildingType
} from '../engine/buildingRegistry';
import { hashCoords } from '../utils/prng';

export const GRID_SIZE = 40;
export const HALF_GRID = GRID_SIZE / 2; // 20 -> playable world spans [-20, +20]
export const STORAGE_KEY = 'nile_haven_save_v1';

export type WaterCellType = 0 | 1 | 2; // 0 = dry, 1 = natural Nile, 2 = dug canal
export type ToolId = 'dig_canal' | 'demolish' | string;

export const BRUSH_TOOLS = ['sandstone_path', 'dig_canal', 'oasis_farm', 'demolish'] as const;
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
}

export interface AutoPalmData {
  id: string;
  gridX: number;
  gridZ: number;
  offsetX: number;
  offsetZ: number;
  seed: number;
  scale: number;
  kind: 'palm' | 'reed';
}

export interface AtmosphereState {
  timeOfDay: number; // 0..1 (0.25 = warm Golden Hour morning/afternoon)
  windStrength: number; // 0..1
}

export interface WorldSnapshot {
  waterMask: WaterCellType[];
  buildings: PlacedBuilding[];
  autoPalms: AutoPalmData[];
}

export interface WorldData extends WorldSnapshot {
  atmosphere: AtmosphereState;
}

export interface PlacementCheckResult {
  valid: boolean;
  reason?: string;
  upgradeBuildingId?: string;
  suggestedRotation?: number;
}

export function getNileCenterWorldX(worldZ: number): number {
  return -3.2 + 0.64 * worldZ + 1.35 * Math.sin(worldZ * 0.19 + 0.3)
    + 0.7 * Math.cos(worldZ * 0.10);
}

function legacyNileCenter(worldZ: number): number {
  return (
    -5.2 +
    Math.sin(worldZ * 0.105 + 0.3) * 3.6 +
    Math.cos(worldZ * 0.052 - 0.6) * 1.65
  );
}

// The v1 format already records the full natural river. Match its course for
// off-map banks and boats; dug canals never affect this choice.
export function getNileCourse(mask: WaterCellType[]): (z: number) => number {
  let modernError = 0, legacyError = 0;
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    let count = 0, sum = 0;
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      if (mask[cellIndex(gx, gz)] === 1) {
        sum += gx - HALF_GRID + 0.5;
        count++;
      }
    }
    if (!count) continue;
    const z = gz - HALF_GRID + 0.5;
    modernError += Math.abs(sum / count - getNileCenterWorldX(z));
    legacyError += Math.abs(sum / count - legacyNileCenter(z));
  }
  return legacyError < modernError ? legacyNileCenter : getNileCenterWorldX;
}

export function getNileHalfWidth(worldZ: number): number {
  return 2.65 + Math.sin(worldZ * 0.14 + 1.2) * 0.35;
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
  terrainChanged: boolean;
  buildingsChanged: boolean;
  atmosphereChanged: boolean;
  addedBuildingIds?: string[];
  upgradedBuildingIds?: string[];
  cycledBuildingId?: string;
  addedPalmIds?: string[];
}) => void;

export class WorldStateManager {
  private state: WorldData;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners = new Set<WorldChangeListener>();
  private maxHistory = 40;

  constructor() {
    this.state = this.createInitialWorld();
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

  private createNaturalNileWaterMask(): WaterCellType[] {
    const mask = new Array<WaterCellType>(GRID_SIZE * GRID_SIZE).fill(0);
    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const { x, z } = gridToWorldCenter(gx, gz, 1, 1);
        const cx = getNileCenterWorldX(z);
        const hw = getNileHalfWidth(z);
        if (Math.abs(x - cx) <= hw) {
          mask[cellIndex(gx, gz)] = 1;
        }
      }
    }
    return mask;
  }

  public createEmptyWorld(): WorldData {
    const waterMask = this.createNaturalNileWaterMask();
    const world: WorldData = {
      waterMask,
      buildings: [],
      autoPalms: [],
      atmosphere: {
        timeOfDay: 0.25,
        windStrength: 0.45
      }
    };
    world.autoPalms = this.computeAutoPalms(world.waterMask, world.buildings);
    return world;
  }

  public createInitialWorld(): WorldData {
    // Load from localStorage if available; otherwise generate starter world
    const loaded = this.loadFromStorage();
    if (loaded) {
      return loaded;
    }
    return this.createStarterDiorama();
  }

  public createStarterDiorama(): WorldData {
    const world = this.createEmptyWorld();

    // Place the starter settlement along the northern sandstone escarpment.
    const canalZ = 9;
    let riverEdgeX = 18;
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      if (world.waterMask[cellIndex(gx, canalZ)] === 1) {
        riverEdgeX = gx;
      }
    }

    // Horizontal main canal + gentle bend south-east into an oasis basin
    for (let dx = 1; dx <= 8; dx++) {
      const cx = riverEdgeX + dx;
      if (isInsideGrid(cx, canalZ)) {
        world.waterMask[cellIndex(cx, canalZ)] = 2;
      }
    }
    for (let dz = 1; dz <= 4; dz++) {
      const cx = riverEdgeX + 8;
      const cz = canalZ + dz;
      if (isInsideGrid(cx, cz)) {
        world.waterMask[cellIndex(cx, cz)] = 2;
      }
    }
    // Small oasis pool at end of canal
    if (isInsideGrid(riverEdgeX + 9, canalZ + 4)) {
      world.waterMask[cellIndex(riverEdgeX + 9, canalZ + 4)] = 2;
    }

    // Starter placements (only placed if building type is currently registered and valid)
    const tryStarterPlace = (
      type: string,
      gx: number,
      gz: number,
      rotation = 0,
      level = 1,
      seed = 1001
    ) => {
      if (!isKnownBuildingType(type)) return;
      const check = this.validatePlacementInternal(
        world.waterMask,
        world.buildings,
        type,
        gx,
        gz,
        rotation
      );
      if (check.valid && !check.upgradeBuildingId) {
        const finalRot = check.suggestedRotation ?? rotation;
        world.buildings.push({
          id: `starter_${type}_${gx}_${gz}`,
          type,
          gridX: gx,
          gridZ: gz,
          rotation: finalRot,
          level,
          seed
        });
      }
    };

    // Nile dock on the east bank north of canal
    let dockPlaced = false;
    for (let gz = canalZ - 6; gz <= canalZ - 2 && !dockPlaced; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const check = this.validatePlacementInternal(
          world.waterMask,
          world.buildings,
          'nile_dock',
          gx,
          gz,
          0
        );
        if (check.valid && check.suggestedRotation === 0) {
          tryStarterPlace('nile_dock', gx, gz, 0, 1, 4101);
          dockPlaced = true;
          break;
        }
      }
    }

    // Canal bridge across the dug canal
    tryStarterPlace('canal_bridge', riverEdgeX + 4, canalZ, 0, 1, 4202);

    // Cozy mud houses around the canal
    tryStarterPlace('mud_house', riverEdgeX + 3, canalZ - 2, 0, 1, 4301);
    tryStarterPlace('mud_house', riverEdgeX + 5, canalZ - 2, 1, 1, 4302);
    tryStarterPlace('mud_house', riverEdgeX + 3, canalZ + 2, 2, 1, 4303);
    tryStarterPlace('mud_house', riverEdgeX + 6, canalZ + 2, 3, 1, 4304);

    // Marketplace, Obelisk, Sphinx, Temple & Oasis Farms in the starter oasis
    tryStarterPlace('marketplace', riverEdgeX + 5, canalZ - 4, 0, 1, 4401);
    tryStarterPlace('obelisk', riverEdgeX + 7, canalZ - 2, 0, 1, 4501);
    tryStarterPlace('sphinx', riverEdgeX + 8, canalZ - 3, 2, 1, 4555);
    tryStarterPlace('column_temple', riverEdgeX + 10, canalZ - 2, 0, 1, 4588);
    tryStarterPlace('oasis_farm', riverEdgeX + 6, canalZ + 1, 0, 1, 4611);
    tryStarterPlace('oasis_farm', riverEdgeX + 7, canalZ + 1, 1, 1, 4612);
    tryStarterPlace('oasis_farm', riverEdgeX + 7, canalZ + 2, 0, 1, 4613);
    tryStarterPlace('palm_grove', riverEdgeX + 10, canalZ + 3, 0, 1, 4601);

    tryStarterPlace('pyramid', riverEdgeX + 9, canalZ - 8, 0, 3, 4801);
    tryStarterPlace('sandstone_path', riverEdgeX + 4, canalZ - 2, 0, 1, 4811);
    tryStarterPlace('sandstone_path', riverEdgeX + 4, canalZ - 1, 0, 1, 4812);
    tryStarterPlace('sandstone_path', riverEdgeX + 4, canalZ + 1, 0, 1, 4813);

    world.autoPalms = this.computeAutoPalms(world.waterMask, world.buildings);
    return world;
  }

  private pushHistory(): void {
    const snap: WorldSnapshot = {
      waterMask: [...this.state.waterMask],
      buildings: this.state.buildings.map((b) => ({ ...b })),
      autoPalms: this.state.autoPalms.map((p) => ({ ...p }))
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
      buildings: this.state.buildings.map((b) => ({ ...b })),
      autoPalms: this.state.autoPalms.map((p) => ({ ...p }))
    };
    this.redoStack.push(JSON.stringify(currentSnap));

    const parsed = JSON.parse(prev) as WorldSnapshot;
    this.state.waterMask = parsed.waterMask;
    this.state.buildings = parsed.buildings.filter((b) => isKnownBuildingType(b.type));
    this.state.autoPalms = parsed.autoPalms;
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
      buildings: this.state.buildings.map((b) => ({ ...b })),
      autoPalms: this.state.autoPalms.map((p) => ({ ...p }))
    };
    this.undoStack.push(JSON.stringify(currentSnap));

    const parsed = JSON.parse(next) as WorldSnapshot;
    this.state.waterMask = parsed.waterMask;
    this.state.buildings = parsed.buildings.filter((b) => isKnownBuildingType(b.type));
    this.state.autoPalms = parsed.autoPalms;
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
    const fresh = this.createStarterDiorama();
    this.state.waterMask = fresh.waterMask;
    this.state.buildings = fresh.buildings;
    this.state.autoPalms = fresh.autoPalms;
    this.state.atmosphere = currentAtmo;
    this.saveToStorage();
    this.emit({
      terrainChanged: true,
      buildingsChanged: true,
      atmosphereChanged: false
    });
  }

  public setAtmosphere(partial: Partial<AtmosphereState>): void {
    if (partial.timeOfDay !== undefined) {
      this.state.atmosphere.timeOfDay = Math.max(0, Math.min(1, partial.timeOfDay));
    }
    if (partial.windStrength !== undefined) {
      this.state.atmosphere.windStrength = Math.max(0, Math.min(1, partial.windStrength));
    }
    this.saveToStorage();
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
    const filteredBuildings = ignoreBuildingId
      ? this.state.buildings.filter((b) => b.id !== ignoreBuildingId)
      : this.state.buildings;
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

  public cycleVariant(id: string): boolean {
    const b = this.state.buildings.find(item => item.id === id);
    if (!b || !getBuildingDefinition(b.type)?.supportsVariantCycle) return false;
    this.pushHistory();
    b.seed += 1;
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
    target.gridX = newGridX;
    target.gridZ = newGridZ;
    target.rotation = finalRot;

    const def = getBuildingDefinition(target.type);
    this.state.autoPalms = this.computeAutoPalms(this.state.waterMask, this.state.buildings);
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
    skipUpgradeCheck = false
  ): PlacementCheckResult {
    const def = getBuildingDefinition(type);
    if (!def) {
      return { valid: false, reason: 'Unbekanntes Bauwerk' };
    }

    const occ = this.buildOccupancySet(buildings);

    const fp = getEffectiveFootprint(def, rotation);

    // Check if footprint overlaps an upgradable building of the exact same type
    if (!skipUpgradeCheck) {
      for (let dz = 0; dz < fp.d; dz++) {
        for (let dx = 0; dx < fp.w; dx++) {
          const tx = gridX + dx;
          const tz = gridZ + dz;
          if (isInsideGrid(tx, tz)) {
            const existing = occ.get(cellIndex(tx, tz));
            if (existing && existing.type === type && existing.level < def.maxLevel) {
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
        if (occ.has(cellIndex(tx, tz))) {
          return { valid: false, reason: 'Bereits bebaut' };
        }
      }
    }

    if (def.placementRule === 'land') {
      for (let dz = 0; dz < fp.d; dz++) {
        for (let dx = 0; dx < fp.w; dx++) {
          if (waterMask[cellIndex(gridX + dx, gridZ + dz)] > 0) {
            return { valid: false, reason: 'Benötigt trockenes Land' };
          }
        }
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
      // Direction indices match buildNileDockMesh pier (-X at r=0):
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

  public canDemolish(gridX: number, gridZ: number): boolean {
    if (!isInsideGrid(gridX, gridZ)) return false;
    if (this.getBuildingAt(gridX, gridZ)) return true;
    if (this.state.waterMask[cellIndex(gridX, gridZ)] === 2) return true;
    return false;
  }

  // Multiple crossed tiles in one pointer sample share flora, storage and scene updates.
  private pendingPaint: { terrain: boolean; added: string[] } | null = null;

  public paintTiles(tool: BrushTool, cells: { gx: number; gz: number }[], rotation: number,
    recordHistory: boolean): { gx: number; gz: number }[] {
    const painted: typeof cells = [];
    const changes = { terrain: false, added: [] as string[] };
    this.pendingPaint = changes;
    try {
      for (const cell of cells) {
        const { gx, gz } = cell;
        const record = recordHistory && painted.length === 0;
        const result = tool === 'dig_canal' ? this.digCanal(gx, gz, record)
          : tool === 'demolish' ? this.demolishAt(gx, gz, record)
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
    const previous = new Set(this.state.autoPalms.map(p => p.id));
    this.state.autoPalms = this.computeAutoPalms(this.state.waterMask, this.state.buildings);
    const addedPalmIds = this.state.autoPalms.filter(p => !previous.has(p.id)).map(p => p.id);
    this.saveToStorage();
    this.emit({ terrainChanged, buildingsChanged: true, atmosphereChanged: false, addedBuildingIds, addedPalmIds });
  }

  public digCanal(gridX: number, gridZ: number, recordHistory = true): boolean {
    if (!this.canDigCanal(gridX, gridZ)) return false;
    if (recordHistory) this.pushHistory();

    this.state.waterMask[cellIndex(gridX, gridZ)] = 2;
    this.finishTileEdit(true);
    return true;
  }

  public demolishAt(gridX: number, gridZ: number, recordHistory = true): 'building' | 'canal' | false {
    if (!isInsideGrid(gridX, gridZ)) return false;
    const existing = this.getBuildingAt(gridX, gridZ);
    if (existing) {
      if (recordHistory) this.pushHistory();
      this.state.buildings = this.state.buildings.filter((b) => b.id !== existing.id);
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
    recordHistory = true
  ): { action: 'placed' | 'upgraded'; building: PlacedBuilding } | null {
    const check = this.validatePlacement(type, gridX, gridZ, rotation);
    if (!check.valid) return null;

    const def = getBuildingDefinition(type);
    if (!def) return null;

    if (recordHistory) this.pushHistory();

    if (check.upgradeBuildingId) {
      const target = this.state.buildings.find((b) => b.id === check.upgradeBuildingId);
      if (!target) return null;
      target.level = Math.min(def.maxLevel, target.level + 1);
      this.saveToStorage();
      this.emit({
        terrainChanged: Boolean(def.providesMoisture),
        buildingsChanged: true,
        atmosphereChanged: false,
        upgradedBuildingIds: [target.id]
      });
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
      seed
    };

    this.state.buildings.push(newBuilding);
    this.finishTileEdit(Boolean(def.providesMoisture), [newBuilding.id]);
    return { action: 'placed', building: { ...newBuilding } };
  }

  private computeAutoPalms(
    waterMask: WaterCellType[],
    buildings: PlacedBuilding[]
  ): AutoPalmData[] {
    const occ = this.buildOccupancySet(buildings);
    const result: AutoPalmData[] = [];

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

        // Lush shoreline reed belt right on the immediate water edge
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
          // Sparse natural shore date palms
          const ox = (((h >>> 8) & 0xff) / 255 - 0.5) * 0.38;
          const oz = (((h >>> 16) & 0xff) / 255 - 0.5) * 0.38;
          result.push({
            id: `palm_${gx}_${gz}`,
            gridX: gx,
            gridZ: gz,
            offsetX: ox,
            offsetZ: oz,
            seed: h ^ 0x55aa,
            scale: 0.68 + ((h & 0xff) / 255) * 0.36,
            kind: 'palm'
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
        buildings: this.state.buildings,
        autoPalms: this.state.autoPalms,
        atmosphere: this.state.atmosphere
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / private mode errors gracefully
    }
  }

  public loadFromStorage(): WorldData | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<WorldData>;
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
        if (
          b &&
          typeof b.id === 'string' &&
          typeof b.type === 'string' &&
          isKnownBuildingType(b.type) &&
          typeof b.gridX === 'number' &&
          typeof b.gridZ === 'number'
        ) {
          const def = getBuildingDefinition(b.type)!;
          validBuildings.push({
            id: b.id,
            type: b.type,
            gridX: Math.floor(b.gridX),
            gridZ: Math.floor(b.gridZ),
            rotation: ((Math.floor(b.rotation || 0) % 4) + 4) % 4,
            level: Math.max(1, Math.min(def.maxLevel, Math.floor(b.level || 1))),
            seed: typeof b.seed === 'number' ? b.seed : 12345
          });
        }
      }

      const atmosphere: AtmosphereState = {
        timeOfDay:
          typeof parsed.atmosphere?.timeOfDay === 'number'
            ? Math.max(0, Math.min(1, parsed.atmosphere.timeOfDay))
            : 0.25,
        windStrength:
          typeof parsed.atmosphere?.windStrength === 'number'
            ? Math.max(0, Math.min(1, parsed.atmosphere.windStrength))
            : 0.45
      };

      const autoPalms = this.computeAutoPalms(waterMask, validBuildings);
      return {
        waterMask,
        buildings: validBuildings,
        autoPalms,
        atmosphere
      };
    } catch {
      return null;
    }
  }
}

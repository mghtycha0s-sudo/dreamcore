import type { PlacedBuilding, WorldSnapshot } from '../state/worldState';
import { cellIndex, isInsideGrid, storeyType, terraceTopY } from '../state/worldState';
import { PARK_QUEUE, getBuildingDefinition, getEffectiveFootprint, isPathTile } from './buildingRegistry';
import { POOL_TILE, SLIDE_SIDES, resolveSlideRoutes, type SlideRoute } from './slideNetwork';
import { resolveCoasterRoutes, type CoasterRoute } from './coasterNetwork';
import { isRailCrossing, resolveRailRoutes, type RailRoute } from './railNetwork';
import { resolveStationPaths, type StationLayout, type StationPaths } from './stationPaths';
import { surrealMode } from './surrealFlag';
import type { ShopVariant } from './shopVariants';
import { ensembleWallColor, wallColors } from './builders/houseModuleBuilder';

export const N = 1, E = 2, S = 4, W = 8;
const sides = [[0, -1, N], [1, 0, E], [0, 1, S], [-1, 0, W]] as const;
type Role = 'nw' | 'ne' | 'sw' | 'se';

export interface AdjacencyContext {
  slideRoute?: SlideRoute;
  /** Grid sides (N=1, E=2, S=4, W=8) with a swimming pool tile on the same level. */
  poolMask?: number;
  /** Pool tiles: diagonal pool neighbours on the same level (NE=1, SE=2, SW=4, NW=8). */
  poolCorners?: number;
  /** Pool tiles: grid sides where a water slide pours in. */
  poolInlets?: number;
  /** Pool tiles: lowest seed of the whole basin, so all its tiles share one style. */
  poolSeed?: number;
  coasterRoute?: CoasterRoute;
  railRoute?: RailRoute;
  /** A rail laid over a footpath: paved across, with crossing posts (Bahnübergang). */
  railCrossing?: boolean;
  station?: StationLayout;
  stationHallDoors?: number;
  stationHallLinks?: number;
  stationHallVault?: number;
  showStationClock?: boolean;
  raisedStationClock?: boolean;
  /** Look a placed tree was clicked to (`PlacedBuilding.treeForm`). */
  treeForm?: number;
  stationCounterSides?: number;
  parkForecourt?: boolean;
  rotation: number;
  sameTypeMask: number;
  localSameTypeMask: number;
  isLocalSeedPeak: boolean;
  pathConnectMask: number;
  localPathConnectMask: number;
  plazaNeighborMask: number;
  pavedNeighborMask?: number;
  waterMask: number;
  // True when the structure's own anchor tile lies on water (floating orbs).
  onWater: boolean;
  /** Set only for a bench standing on a path: grid sides (N=1…W=8) where the walkway goes on. */
  benchPathSides?: number;
  /** Grid sides (N=1, E=2, S=4, W=8) where a path continues one terrace level higher. */
  stairUpMask: number;
  /**
   * Fences: for each grid side N, E, S, W how far the railing reaches from the
   * tile centre to join the neighbour (a gate needs more than half a tile), or
   * null when that side stays open.
   */
  fenceLinks?: (number | null)[];
  /**
   * Stackable modules (houses): for each grid side N, E, S, W the neighbouring
   * module's [bottom, top] in storeys, relative to this module's own base
   * (one storey = one terrace step), or null when there is none.
   */
  moduleSides?: ([number, number] | null)[];
  /** The connected house ensemble this module belongs to. */
  ensemble?: EnsembleInfo;
  /** Grid sides whose ground floor opens as a column arcade (rows, courtyards). */
  arcadeMask?: number;
  /**
   * Mondarkaden: this one-storey moon house stands in a straight row of at least three on one
   * level. `front` is the grid side index (0 = N … 3 = W) of the shared arcade, `centre` marks
   * the one house that carries the higher arch with the pearl.
   */
  moonArcade?: { front: number; centre: boolean };
  /** Grid sides facing an enclosed courtyard. */
  courtMask?: number;
  /** This module furnishes the empty courtyard on its south side with a fountain. */
  courtFountain?: boolean;
  /** This module carries a roof garden centred on its south-east corner. */
  roofGarden?: boolean;
  /** One north-west owner draws the lantern or garden for a level roof. */
  sharedRoof?: { width: number; depth: number; owner: boolean };
  /**
   * Role of this roof in a building of several heights. `overlooked`: a taller
   * part of the building looks onto it, so it is a terrace. `bench`: side of a
   * taller wall to sit against, or -1. `lead`: the one module of this level
   * roof that carries its skylight.
   */
  stepRoof?: { overlooked: boolean; bench: number; lead: boolean };
  /** Diagonal offsets of free inner L-corners this module plants a tree in. */
  cornerGardens?: [number, number][];
  /** Exposed upper-storey edges that carry a balcony, indexed by storey. */
  glassBalconies?: number[];
  /** Both entrances are open, but only one hall supplies the span. */
  glassBridges?: { side: number; floor: number; ownsSpan: boolean }[];
  joinedStoreys?: number[];
  mixedStoreys?: number[];
  /**
   * Sides where a shop and a house storey meet at the same height: they fuse
   * into one Geschäftshaus (flush walls, shared bands, one colour).
   */
  fusedStoreys?: number[];
  /**
   * Colour slot of this module inside a larger ensemble: neighbouring houses
   * pick different tones from one pastel family, like a row of harbour houses.
   */
  colorSlot?: number;
  /** Wall tone of this house module: the ensemble's tone, or its own after a colour change. */
  wallTone?: number;
  /** Ensemble seed and colour slot of the house whose colour a shop adopts (Geschäftshaus). */
  hostSeed?: number;
  hostSlot?: number;
  /** Wall tone of that house, which wins over seed and slot. */
  hostTone?: number;
  /** A glass section set directly on a house: built as a penthouse with a roof terrace. */
  penthouse?: boolean;
  /** The penthouse sits on a shop: a roof winter garden with café tables instead of a pool. */
  penthouseOnShop?: boolean;
  /** First unit of a joined group of house penthouses: furnishes the shared flat (Surreal-Test). */
  penthouseLead?: boolean;
  /** Doors that join a shop to a glass hall at the same physical height. */
  retailPassages?: number[];
  shopVariants?: readonly (ShopVariant | null)[];
  storeyDesigns?: readonly (string | null)[];
  upperSection?: boolean;
  coveredSection?: boolean;
  glassRoof?: { axis: 'x' | 'z'; rise: number };
  sections?: { type: string; offset: number; level: number; context: AdjacencyContext }[];
  // Midpoints of actual shared unit edges, in mesh coordinates.
  contacts: { x: number; z: number; side: number; ownsEdge: boolean }[];
  cluster2x2: {
    isPartOf2x2: boolean;
    role: Role | null;
    isAnchor: boolean;
    centerX: number;
    centerZ: number;
    variant: number;
  };
}

function localMask(mask: number, rotation: number): number {
  return ((mask >> rotation) | (mask << (4 - rotation))) & 15;
}

function localPoint(x: number, z: number, rotation: number): [number, number] {
  switch (rotation) {
    case 1: return [z, -x];
    case 2: return [-x, -z];
    case 3: return [-z, x];
    default: return [x, z];
  }
}

// Sides (in local, unrotated space) where a structure opens onto a path.
const entranceMasks: Record<string, number> = {
  dream_path: 15, dream_bridge: N | S, pastel_house: S, pink_spire: S, monolith_arch: N | S, dream_door: S,
  vending_machine: S, phone_booth: S, handless_clock: S, stair_tower: 15, wooden_pier: N | S, glass_hall: S,
  lantern_pavilion: N | S, dream_chapel: S, moon_observatory: S, market_shop: 15,
  park_gate: N | S, park_coaster: S, park_coaster_station: S, rail_station: S, park_ferris_wheel: S, park_ferris_wheel_large: S, pool_diving_tower: 15, oculus_sanctuary: 15, rib_pyramid: S, pillar_rotunda: 15, park_carousel: 15,
  park_spiral_slide: E | W, park_wave_slides: N, park_entrance: N | S,
  park_queue: 15, park_snack: S, park_candyfloss: S, park_bench: S,
  park_swing_ride: 15, park_teacups: 15, park_playground: S
};

/** Length of the fence arm from its tile centre towards this neighbour tile, or null. */
function fenceReach(
  other: { b: PlacedBuilding; w: number; d: number; type: string },
  x: number, z: number, dx: number
): number | null {
  if (other.type === 'park_fence') return 0.5;
  // Gates run along grid x at even rotations; their ends carry the arch pillars
  const atEnd = (other.b.rotation % 2 === 0) === (dx !== 0);
  if (other.type === 'park_gate') return atEnd ? 0.52 : null;
  if (other.type !== 'park_entrance' || isGatePassage(other, x, z)) return null;
  return atEnd ? 0.62 : 0.72;
}

/** The middle tile of the 3×1 entrance, where the path runs through. */
function isGatePassage(
  gate: { b: PlacedBuilding; w: number; d: number }, x: number, z: number
): boolean {
  return x === gate.b.gridX + Math.floor(gate.w / 2) && z === gate.b.gridZ + Math.floor(gate.d / 2);
}

// Structures a path tile always pavers up to, regardless of facing.
const PAVING_JOINERS = new Set([
  'floating_orb', 'pink_spire', 'dream_bridge', 'monolith_arch', 'dream_door',
  'vending_machine', 'phone_booth', 'handless_clock', 'stair_tower', 'dream_pool', 'wooden_pier'
]);

export type EnsembleKind = 'pavillon' | 'wohnturm' | 'doppelhaus' | 'zeile' | 'winkel' | 'villa' | 'hofhaus' | 'siedlung' | 'hangsiedlung';

export interface EnsembleInfo {
  seed: number;
  size: number;
  kind: EnsembleKind;
  label: string;
  /** Most storeys of any module in the ensemble. */
  floors: number;
}

export const ENSEMBLE_LABELS: Record<EnsembleKind, string> = {
  pavillon: 'Pavillon',
  wohnturm: 'Wohnturm',
  doppelhaus: 'Doppelhaus',
  zeile: 'Zeilenhaus mit Laubengang',
  winkel: 'Winkelhaus',
  villa: 'Stadtvilla',
  hofhaus: 'Hofhaus',
  siedlung: 'Siedlung',
  hangsiedlung: 'Hangsiedlung'
};

/** Structures built from stackable 1×1 modules that fuse with their neighbours. */
export const MODULE_TYPES = new Set(['pastel_house', 'glass_hall', 'market_shop']);

const GLASS_ENSEMBLE_LABELS: Record<EnsembleKind, string> = {
  pavillon: 'Glaspavillon',
  wohnturm: 'Glasatrium',
  doppelhaus: 'Doppelhalle',
  zeile: 'Glaspassage',
  winkel: 'Wintergarten',
  villa: 'Palmenhaus',
  hofhaus: 'Glashof',
  siedlung: 'Glasgalerien',
  hangsiedlung: 'Terrassengalerien'
};

const SHOP_ENSEMBLE_LABELS: Record<EnsembleKind, string> = {
  pavillon: 'Kleiner Laden',
  wohnturm: 'Geschäftshaus',
  doppelhaus: 'Doppelladen',
  zeile: 'Ladenzeile',
  winkel: 'Eckpassage',
  villa: 'Markthalle',
  hofhaus: 'Markthof',
  siedlung: 'Ladenpassage',
  hangsiedlung: 'Terrassenmarkt'
};

export class AdjacencyResolver {
  readonly stationPaths: StationPaths;
  readonly occupancy = new Map<number, string>();
  readonly contexts = new Map<string, AdjacencyContext>();

  constructor(world: Pick<WorldSnapshot, 'buildings' | 'waterMask'> & { levelMask?: number[] }) {
    const levelOf = (x: number, z: number) => world.levelMask?.[cellIndex(x, z)] ?? 0;
    const tiles = world.buildings.flatMap(b => {
      const def = getBuildingDefinition(b.type);
      if (!def) return [];
      const { w, d } = getEffectiveFootprint(def, b.rotation);
      for (let z = b.gridZ; z < b.gridZ + d; z++) {
        for (let x = b.gridX; x < b.gridX + w; x++) {
          if (isInsideGrid(x, z)) this.occupancy.set(cellIndex(x, z), b.id);
        }
      }
      return [{ b, w, d, type: def.id }];
    });
    const byId = new Map(tiles.map(tile => [tile.b.id, tile]));
    const railRoutes = resolveRailRoutes(world, { cellIndex, isInsideGrid }, terraceTopY);
    this.stationPaths = resolveStationPaths(world.buildings, this.occupancy, railRoutes, world.levelMask);
    const at = (x: number, z: number) => isInsideGrid(x, z)
      ? byId.get(this.occupancy.get(cellIndex(x, z)) ?? '') : undefined;

    for (const { b, w, d, type } of tiles) {
      const ctx: AdjacencyContext = {
        isLocalSeedPeak: true, rotation: b.rotation, sameTypeMask: 0, localSameTypeMask: 0,
        pathConnectMask: 0, localPathConnectMask: 0, plazaNeighborMask: 0, waterMask: 0, contacts: [],
        onWater: world.waterMask[cellIndex(b.gridX, b.gridZ)] > 0, stairUpMask: 0,
        cluster2x2: { isPartOf2x2: false, role: null, isAnchor: false, centerX: 0, centerZ: 0, variant: 0 }
      };
      if (type === 'park_fence') ctx.fenceLinks = [null, null, null, null];
      if (b.treeForm) ctx.treeForm = b.treeForm;
      const index = cellIndex(b.gridX, b.gridZ);
      if (this.stationPaths.forecourts.has(index)) ctx.parkForecourt = true;
      ctx.station = this.stationPaths.stations.get(index);
      if (isRailCrossing(b)) ctx.railCrossing = true;
      if (ctx.station?.vaultSide !== undefined) {
        ctx.showStationClock = !b.clockTowerHidden;
        ctx.raisedStationClock = b.raisedStationClock;
      }
      ctx.stationHallDoors = this.stationPaths.hallDoors.get(index);
      ctx.stationHallLinks = this.stationPaths.hallLinks.get(index);
      ctx.stationHallVault = this.stationPaths.hallVaults.get(index);
      // Extend the chosen vault through the platform to a second hall. Preserve
      // any primary roof assigned by another station, and leave footpaths alone.
      if (surrealMode() && ctx.stationHallLinks && b.level === 1 && ctx.stationHallVault === undefined) {
        for (const [side, [dx, dz, flag]] of sides.entries()) {
          if (!(ctx.stationHallLinks & flag)) continue;
          const platform = this.stationPaths.stations.get(cellIndex(b.gridX + dx, b.gridZ + dz));
          if (platform?.vaultSide === side) {
            ctx.stationHallVault = side;
            break;
          }
        }
      }
      ctx.stationCounterSides = this.stationPaths.counterSides.get(index);
      if (type === 'park_bench' && isPathTile(b)) ctx.benchPathSides = 0;
      for (const [dx, dz, side] of sides) {
        const length = dx ? d : w;
        for (let i = 0; i < length; i++) {
          const x = b.gridX + (dx ? (dx > 0 ? w : -1) : i);
          const z = b.gridZ + (dz ? (dz > 0 ? d : -1) : i);
          if (!isInsideGrid(x, z)) continue;
          if (world.waterMask[cellIndex(x, z)]) ctx.waterMask |= side;
          const other = at(x, z);
          if (!other || other.b.id === b.id) continue;
          // Neighbours on another terrace level don't merge – except paths one step apart,
          // which open towards each other and the lower one builds a stair.
          const rise = levelOf(x, z) - levelOf(b.gridX, b.gridZ);
          if (ctx.benchPathSides !== undefined && isPathTile(other.b) && Math.abs(rise) <= 1) {
            ctx.benchPathSides |= side;
          }
          if (rise !== 0) {
            // Rails on a level crossing stay level: no stairs up to them
            if (isPathTile(b) && isPathTile(other.b) && Math.abs(rise) === 1 && !isRailCrossing(b) && !isRailCrossing(other.b)) {
              ctx.pathConnectMask |= side;
              if (rise === 1) ctx.stairUpMask |= side;
              // A queue line carries on up or down the steps
              if (type === PARK_QUEUE && other.type === PARK_QUEUE) ctx.sameTypeMask |= side;
            }
            continue;
          }
          if (other.type === POOL_TILE) ctx.poolMask = (ctx.poolMask ?? 0) | side;
          // `side` is a bit; its index in N, E, S, W order places the arm
          if (ctx.fenceLinks) ctx.fenceLinks[Math.log2(side)] = fenceReach(other, x, z, dx);
          if (other.type === type) {
            ctx.sameTypeMask |= side;
            // Break equal-seed ties in reading order, independent of placement order.
            if (other.b.seed > b.seed || (other.b.seed === b.seed &&
              cellIndex(other.b.gridX, other.b.gridZ) < cellIndex(b.gridX, b.gridZ))) {
              ctx.isLocalSeedPeak = false;
            }
            const [lx, lz] = localPoint(x + 0.5 - dx / 2 - b.gridX - w / 2,
              z + 0.5 - dz / 2 - b.gridZ - d / 2, b.rotation);
            ctx.contacts.push({ x: lx, z: lz, side: localMask(side, b.rotation), ownsEdge: side === E || side === S });
          }
          const facing = localMask(localMask(side, 2), other.b.rotation);
          if (isPathTile(other.b)) ctx.pavedNeighborMask = (ctx.pavedNeighborMask ?? 0) | side;
          const joinsPaving = isPathTile(b) && PAVING_JOINERS.has(other.type);
          if (isPathTile(b) && (this.stationPaths.hallDoors.has(cellIndex(x, z)) ||
            this.stationPaths.stations.has(cellIndex(x, z))) && this.stationPaths.edges[index] & side) ctx.pathConnectMask |= side;
          // Walkway is open on every side, whatever the thing standing on it faces
          const opens = isPathTile(other.b) ? 15 : entranceMasks[other.type];
          // The 3×1 entrance only opens at its middle tile, not at the booths
          const solidEnd = other.type === 'park_entrance' && !isGatePassage(other, x, z);
          if (joinsPaving || (!solidEnd && (opens & facing))) ctx.pathConnectMask |= side;
        }
      }
      ctx.isLocalSeedPeak &&= ctx.sameTypeMask !== 0;
      ctx.localSameTypeMask = localMask(ctx.sameTypeMask, b.rotation);
      ctx.localPathConnectMask = localMask(ctx.pathConnectMask, b.rotation);
      this.contexts.set(b.id, ctx);
    }

    for (const [id, route] of resolveSlideRoutes(world, { cellIndex, isInsideGrid }, terraceTopY)) {
      this.contexts.get(id)!.slideRoute = route;
      const pool = route.outlet && this.contexts.get(route.outlet.poolId);
      if (pool) pool.poolInlets = (pool.poolInlets ?? 0) | (1 << ((route.outlet!.side + 2) % 4));
    }

    // Swimming pools: tiles on one level fuse into a basin with one style
    const pools = tiles.filter(t => t.type === POOL_TILE);
    const poolAt = (x: number, z: number, level: number) => {
      const t = at(x, z);
      return t?.type === POOL_TILE && levelOf(x, z) === level ? t : undefined;
    };
    const basinSeen = new Set<string>();
    for (const start of pools) {
      if (basinSeen.has(start.b.id)) continue;
      const level = levelOf(start.b.gridX, start.b.gridZ);
      const basin = [start];
      basinSeen.add(start.b.id);
      for (const t of basin) {
        for (const [dx, dz] of SLIDE_SIDES) {
          const n = poolAt(t.b.gridX + dx, t.b.gridZ + dz, level);
          if (n && !basinSeen.has(n.b.id)) { basinSeen.add(n.b.id); basin.push(n); }
        }
      }
      const seed = Math.min(...basin.map(t => t.b.seed));
      for (const t of basin) {
        const ctx = this.contexts.get(t.b.id)!;
        ctx.poolSeed = seed;
        ctx.poolCorners = 0;
        ([[1, -1], [1, 1], [-1, 1], [-1, -1]] as const).forEach(([dx, dz], i) => {
          if (poolAt(t.b.gridX + dx, t.b.gridZ + dz, level)) ctx.poolCorners! |= 1 << i;
        });
      }
    }
    for (const [id, route] of railRoutes) {
      this.contexts.get(id)!.railRoute = route;
    }
    for (const [id, route] of resolveCoasterRoutes(world, { cellIndex, isInsideGrid }, terraceTopY)) {
      this.contexts.get(id)!.coasterRoute = route;
    }

    // Stackable modules fuse storey by storey within their own family.
    const modules = tiles.filter(t => MODULE_TYPES.has(t.type));
    if (modules.length) {
      const parent = new Map<string, string>(modules.map(t => [t.b.id, t.b.id]));
      const find = (id: string): string => {
        let r = id;
        while (parent.get(r) !== r) r = parent.get(r)!;
        parent.set(id, r);
        return r;
      };
      for (const { b, type } of modules) {
        const ctx = this.contexts.get(b.id)!;
        const own = levelOf(b.gridX, b.gridZ);
        ctx.moduleSides = sides.map(([dx, dz]) => {
          const x = b.gridX + dx, z = b.gridZ + dz;
          const other = at(x, z);
          if (other?.type !== type) return null;
          const bottom = levelOf(x, z) - own;
          const top = bottom + other.b.level;
          if (bottom < b.level && top > 0) parent.set(find(b.id), find(other.b.id));
          return [bottom, top] as [number, number];
        });
      }
      const members = new Map<string, typeof modules>();
      for (const t of modules) {
        const root = find(t.b.id);
        const list = members.get(root) ?? [];
        list.push(t);
        members.set(root, list);
      }
      for (const group of members.values()) this.classifyEnsemble(group.map(t => t.b), levelOf);
    }

    const floorType = (tile: (typeof tiles)[number] | undefined, floor: number) => {
      if (!tile || !MODULE_TYPES.has(tile.type)) return undefined;
      const localFloor = floor - levelOf(tile.b.gridX, tile.b.gridZ);
      return localFloor >= 0 && localFloor < tile.b.level ? storeyType(tile.b, localFloor) : undefined;
    };
    const halls = modules.filter(t => t.type === 'glass_hall' || t.b.storeys?.includes('glass_hall'))
      .sort((a, b) => cellIndex(a.b.gridX, a.b.gridZ) - cellIndex(b.b.gridX, b.b.gridZ));
    const bridgeCells = new Set<number>();
    for (const { b } of halls) {
      const ctx = this.contexts.get(b.id)!;
      const own = levelOf(b.gridX, b.gridZ);
      for (const [dx, dz, side] of sides) {
        if (side !== E && side !== S) continue;
        const x = b.gridX + dx, z = b.gridZ + dz;
        const end = at(x + dx, z + dz);
        const gap = cellIndex(x, z);
        if (!end || at(x, z) || bridgeCells.has(gap)) continue;
        const endCtx = this.contexts.get(end.b.id)!;
        const opposite = localMask(side, 2);
        if (((ctx.courtMask ?? 0) & side) || ((endCtx.courtMask ?? 0) & opposite)) continue;
        const other = levelOf(end.b.gridX, end.b.gridZ);
        let floor = Math.min(own + b.level, other + end.b.level) - 1;
        const hall = at(b.gridX, b.gridZ);
        while (floor > Math.max(own, other, levelOf(x, z)) &&
          (floorType(hall, floor) !== 'glass_hall' || floorType(end, floor) !== 'glass_hall')) floor--;
        if (floor <= Math.max(own, other, levelOf(x, z))) continue;
        (ctx.glassBridges ??= []).push({ side, floor: floor - own, ownsSpan: true });
        (endCtx.glassBridges ??= []).push({ side: opposite, floor: floor - other, ownsSpan: false });
        bridgeCells.add(gap);
      }
    }

    for (const { b } of halls) {
      const ctx = this.contexts.get(b.id)!;
      const own = levelOf(b.gridX, b.gridZ);
      const front = localMask(S, 4 - b.rotation);
      const facadeOrder = [front, localMask(front, 1), localMask(front, 3), localMask(front, 2)];
      const overhangFits = (x: number, z: number, floor: number) => {
        const below = at(x, z);
        return (!below || isPathTile(below.b)) && levelOf(x, z) < floor;
      };
      const balconies = new Array<number>(b.level).fill(0);
      for (let k = 1; k < b.level; k++) {
        if (storeyType(b, k) !== 'glass_hall') continue;
        let openSides = 0;
        for (const [dx, dz, side] of sides) {
          const x = b.gridX + dx, z = b.gridZ + dz;
          if (!overhangFits(x, z, own + k)) continue;
          if (ctx.glassBridges?.some(bridge => bridge.side === side && bridge.floor === k)) continue;
          openSides |= side;
          const continuesAlongFacade = [-1, 1].some(step => {
            const ax = b.gridX - step * dz, az = b.gridZ + step * dx;
            const neighbour = at(ax, az);
            return floorType(neighbour, own + k) === 'glass_hall' &&
              overhangFits(ax + dx, az + dz, own + k);
          });
          if (((ctx.courtMask ?? 0) & side) || side === front || continuesAlongFacade) balconies[k] |= side;
        }
        balconies[k] ||= facadeOrder.find(side => (openSides & side) !== 0) ?? 0;
      }
      if (balconies.some(mask => mask !== 0)) ctx.glassBalconies = balconies;
    }

    for (const { b } of modules) {
      const ctx = this.contexts.get(b.id)!;
      const own = levelOf(b.gridX, b.gridZ);
      const neighbours = sides.map(([dx, dz]) => at(b.gridX + dx, b.gridZ + dz));
      ctx.shopVariants = b.shopVariants;
      if (b.design || b.upperDesigns) ctx.storeyDesigns = [b.design ?? null, ...b.upperDesigns ?? []];
      const joined = new Array<number>(b.level).fill(0);
      const mixed = new Array<number>(b.level).fill(0);
      const retail = new Array<number>(b.level).fill(0);
      const fused = new Array<number>(b.level).fill(0);
      for (let k = 0; k < b.level; k++) {
        const ownType = storeyType(b, k);
        neighbours.forEach((neighbor, side) => {
          const type = floorType(neighbor, own + k);
          if (type === undefined) return;
          if (type === ownType) joined[k] |= 1 << side;
          else mixed[k] |= 1 << side;
          if ((ownType === 'market_shop' && type === 'pastel_house') ||
              (ownType === 'pastel_house' && type === 'market_shop')) {
            fused[k] |= 1 << side;
          }
          if ((ownType === 'market_shop' && type === 'glass_hall') ||
              (ownType === 'glass_hall' && type === 'market_shop')) {
            retail[k] |= 1 << side;
          }
        });
      }
      const roof = (k: number) => {
        const acrossX = (joined[k] & (E | W)) !== 0;
        const acrossZ = (joined[k] & (N | S)) !== 0;
        if (acrossX === acrossZ) return undefined;
        const index = acrossX ? b.gridX : b.gridZ;
        return { axis: acrossX ? 'x' as const : 'z' as const, rise: [0.21, 0.31, 0.24][index % 3] };
      };
      ctx.joinedStoreys = joined;
      if (mixed.some(Boolean)) ctx.mixedStoreys = mixed;
      if (fused.some(Boolean)) ctx.fusedStoreys = fused;
      // A shop takes the colour of a house it carries or touches
      if (b.storeys?.includes('pastel_house')) {
        ctx.hostSeed = ctx.ensemble?.seed ?? b.seed;
        ctx.hostSlot = ctx.colorSlot;
        ctx.hostTone = ctx.wallTone;
      } else {
        fused.forEach((mask, k) => {
          if (ctx.hostSeed !== undefined || storeyType(b, k) !== 'market_shop') return;
          neighbours.forEach((neighbor, side) => {
            if (ctx.hostSeed === undefined && neighbor && mask & (1 << side)) {
              const host = this.contexts.get(neighbor.b.id);
              ctx.hostSeed = host?.ensemble?.seed ?? neighbor.b.seed;
              ctx.hostSlot = host?.colorSlot;
              ctx.hostTone = host?.wallTone;
            }
          });
        });
      }
      if (retail.some(Boolean)) ctx.retailPassages = retail;
      if (!b.storeys) {
        if (b.type === 'glass_hall') ctx.glassRoof = roof(b.level - 1);
        continue;
      }

      const sections: NonNullable<AdjacencyContext['sections']> = [];
      for (let offset = 0; offset < b.level;) {
        const type = storeyType(b, offset);
        let end = offset + 1;
        while (end < b.level && storeyType(b, end) === type) end++;
        const lower = offset > 0;
        const covered = end < b.level;
        sections.push({
          type, offset, level: end - offset,
          context: {
            ...ctx,
            joinedStoreys: joined.slice(offset, end),
            mixedStoreys: mixed.slice(offset, end),
            fusedStoreys: fused.slice(offset, end),
            penthouse: type === 'glass_hall' && lower &&
              ['pastel_house', 'market_shop'].includes(storeyType(b, offset - 1)) ? true : undefined,
            penthouseOnShop: type === 'glass_hall' && lower && storeyType(b, offset - 1) === 'market_shop' ? true : undefined,
            retailPassages: ctx.retailPassages?.slice(offset, end),
            shopVariants: ctx.shopVariants?.slice(offset, end),
            storeyDesigns: ctx.storeyDesigns?.slice(offset, end),
            moduleSides: neighbours.map(neighbor => {
              if (!neighbor) return null;
              const bottom = levelOf(neighbor.b.gridX, neighbor.b.gridZ) - own;
              const top = bottom + neighbor.b.level;
              if (floorType(neighbor, own + Math.max(bottom, offset)) !== type) return null;
              let matchingTop = Math.max(bottom, offset);
              while (matchingTop < top && floorType(neighbor, own + matchingTop) === type) matchingTop++;
              return [bottom - offset, matchingTop - offset];
            }),
            upperSection: lower,
            coveredSection: covered,
            arcadeMask: lower ? undefined : ctx.arcadeMask,
            courtFountain: lower ? undefined : ctx.courtFountain,
            cornerGardens: lower ? undefined : ctx.cornerGardens,
            roofGarden: undefined,
            glassBalconies: ctx.glassBalconies?.slice(offset, end),
            glassBridges: ctx.glassBridges?.filter(link => link.floor >= offset && link.floor < end)
              .map(link => ({ ...link, floor: link.floor - offset })),
            glassRoof: type === 'glass_hall' && !covered ? roof(end - 1) : undefined
          }
        });
        offset = end;
      }
      ctx.sections = sections;
    }

    // Joined penthouses on houses form one flat with one shared roof. The first
    // unit in reading order leads it: only that one furnishes the flat.
    const flats = new Map<string, { x: number; z: number; floor: number; joined: number; ctx: AdjacencyContext }>();
    for (const { b } of modules) {
      for (const section of this.contexts.get(b.id)!.sections ?? []) {
        if (!section.context.penthouse || section.context.penthouseOnShop) continue;
        const floor = levelOf(b.gridX, b.gridZ) + section.offset;
        flats.set(`${b.gridX},${b.gridZ},${floor}`, {
          x: b.gridX, z: b.gridZ, floor, joined: section.context.joinedStoreys?.[0] ?? 0, ctx: section.context
        });
      }
    }
    const visited = new Set<string>();
    for (const [key, first] of [...flats].sort(([, a], [, b]) => a.z - b.z || a.x - b.x)) {
      if (visited.has(key)) continue;
      first.ctx.penthouseLead = true;
      visited.add(key);
      const open = [first];
      for (let flat = open.pop(); flat; flat = open.pop()) {
        for (const [side, [dx, dz]] of sides.entries()) {
          if (!(flat.joined & (1 << side))) continue;
          const next = `${flat.x + dx},${flat.z + dz},${flat.floor}`;
          const other = flats.get(next);
          if (!other || visited.has(next)) continue;
          visited.add(next);
          open.push(other);
        }
      }
    }

    // Visit potential intersections in reading order. Four distinct owners also
    // handles rotated rectangular footprints meeting at the same vertex.
    tiles.sort((a, b) => (a.b.gridZ + a.d) - (b.b.gridZ + b.d) || (a.b.gridX + a.w) - (b.b.gridX + b.w));
    for (const nw of tiles) {
      const x = nw.b.gridX + nw.w, z = nw.b.gridZ + nw.d;
      const ne = at(x, z - 1), sw = at(x - 1, z), se = at(x, z);
      if (!ne || !sw || !se) continue;
      const members = [nw, ne, sw, se];
      if (new Set(members).size !== 4 || members.some(t => t.type !== nw.type ||
        levelOf(t.b.gridX, t.b.gridZ) !== levelOf(nw.b.gridX, nw.b.gridZ) ||
        this.contexts.get(t.b.id)!.cluster2x2.isPartOf2x2)) continue;
      const roles: Role[] = ['nw', 'ne', 'sw', 'se'];
      const variant = members.reduce((sum, t) => (sum + t.b.seed) & 3, 0);
      members.forEach(({ b, w, d }, i) => {
        const [centerX, centerZ] = localPoint(x - b.gridX - w / 2, z - b.gridZ - d / 2, b.rotation);
        this.contexts.get(b.id)!.cluster2x2 = { isPartOf2x2: true, isAnchor: i === 0,
          role: roles[i], centerX, centerZ, variant: i === 0 ? variant : 0 };
      });
    }

    // A plaza opens its entire common edge to a neighbouring paved tile.
    for (const { b, type } of tiles) {
      const ctx = this.contexts.get(b.id)!;
      if (type !== 'dream_path' || !ctx.cluster2x2.isPartOf2x2) continue;
      for (const [dx, dz, side] of sides) {
        const other = at(b.gridX + dx, b.gridZ + dz);
        if (other?.type === type) {
          ctx.plazaNeighborMask |= side;
        }
      }
    }
  }

  /** Recognises what a connected group of modules forms and assigns its details. */
  private classifyEnsemble(group: PlacedBuilding[], levelOf: (x: number, z: number) => number): void {
    const key = (x: number, z: number) => `${x},${z}`;
    const cells = new Set(group.map(b => key(b.gridX, b.gridZ)));
    const has = (x: number, z: number) => cells.has(key(x, z));
    const free = (x: number, z: number) => isInsideGrid(x, z) && !this.occupancy.has(cellIndex(x, z));
    const floors = Math.max(...group.map(b => b.level));
    // Each variant click raises a house's seed and colorShift together: take them back out so
    // the ensemble's colours stay put when one of its houses (say the lowest-seeded) is clicked
    const seed = Math.min(...group.map(b => b.seed - (b.colorShift ?? 0)));

    // Courtyards: a foreign cell whose eight neighbours all belong to the ensemble
    const court = new Set<string>();
    for (const b of group) {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const x = b.gridX + dx, z = b.gridZ + dz;
        if (has(x, z) || !isInsideGrid(x, z)) continue;
        let ring = true;
        for (let rz = -1; rz <= 1 && ring; rz++) for (let rx = -1; rx <= 1; rx++) {
          if ((rx || rz) && !has(x + rx, z + rz)) { ring = false; break; }
        }
        if (ring) court.add(key(x, z));
      }
    }
    const blocks = group.filter(b => has(b.gridX + 1, b.gridZ) && has(b.gridX, b.gridZ + 1) && has(b.gridX + 1, b.gridZ + 1));
    const rowX = group.every(b => b.gridZ === group[0].gridZ);
    const rowZ = group.every(b => b.gridX === group[0].gridX);
    const terraces = new Set(group.map(b => levelOf(b.gridX, b.gridZ)));

    let kind: EnsembleKind;
    if (court.size) kind = 'hofhaus';
    else if (group.length === 1) kind = floors >= (group[0].type === 'glass_hall' ? 2 : 3) ? 'wohnturm' : 'pavillon';
    else if (group.length === 2) kind = 'doppelhaus';
    else if (rowX || rowZ) kind = 'zeile';
    else if (group.length === 4 && blocks.length === 1) kind = 'villa';
    else if (group.length === 3) kind = 'winkel';
    else kind = terraces.size > 1 ? 'hangsiedlung' : 'siedlung';
    const type = group[0].type;
    const labels = type === 'market_shop' ? SHOP_ENSEMBLE_LABELS
      : type === 'glass_hall' ? GLASS_ENSEMBLE_LABELS : ENSEMBLE_LABELS;
    const ensemble: EnsembleInfo = { seed, size: group.length, kind, label: labels[kind], floors };

    // Mondarkaden: at least three one-storey moon houses in a straight row on one level read as
    // one building. Mixed rows, taller houses and plain pastel rows keep their previous look.
    const moonRow = kind === 'zeile' && group.length >= 3 && terraces.size === 1 &&
      group.every(m => m.type === 'pastel_house' && m.level === 1 && !m.storeys && m.design === 'moon');

    // A row opens one long side as an arcade: towards paths, else towards the camera.
    let rowArcade = 0;
    if (kind === 'zeile') {
      const [a, b] = rowX ? [N, S] : [W, E];
      const towards = (side: number) => group.filter(m => (this.contexts.get(m.id)!.pathConnectMask & side) !== 0).length;
      rowArcade = towards(a) > towards(b) ? a : b;
      // Without a path the Mondarkaden face the default camera (south-west), so the arches read.
      if (moonRow && towards(a) === towards(b)) rowArcade = rowX ? S : W;
    }

    const moonOrder = moonRow ? [...group].sort((a, b) => (a.gridX + a.gridZ) - (b.gridX + b.gridZ)) : [];
    const moonCentre = moonOrder[Math.floor((moonOrder.length - 1) / 2)]?.id;
    if (moonRow) ensemble.label = 'Mondarkaden';

    // Roof gardens on 2×2 blocks whose four roofs are level with each other
    const gardenUsed = new Set<string>();
    const top = (b: PlacedBuilding) => levelOf(b.gridX, b.gridZ) + b.level;
    const byCell = new Map(group.map(b => [key(b.gridX, b.gridZ), b]));
    const gardens = new Set<string>();
    // Keep a single focal point on a rectangular building. Never span a
    // courtyard, a gap, a glass penthouse or an independently floating storey.
    const shared = surrealMode() && (type === 'pastel_house' || type === 'market_shop');
    const roof = (members: PlacedBuilding[], origin: PlacedBuilding, width: number, depth: number) => {
      for (const tile of members) {
        this.contexts.get(tile.id)!.sharedRoof = { width, depth, owner: tile === origin };
        gardenUsed.add(tile.id);
      }
    };
    const levelWith = (b: PlacedBuilding, first: PlacedBuilding) =>
      !b.storeys && top(b) === top(first) && b.level === first.level;
    if (shared && type === 'market_shop' && (rowX || rowZ) && group.length > 1) {
      // An apartment above one shop interrupts the vault. Each remaining
      // run of level roofs can still form a covered shopping arcade.
      const line = [...group].sort((a, b) => a.gridX + a.gridZ - b.gridX - b.gridZ);
      for (let i = 0; i < line.length;) {
        const first = line[i++];
        if (first.storeys) continue;
        const run = [first];
        while (i < line.length && run.length < 5 && levelWith(line[i], first)) run.push(line[i++]);
        if (run.length >= 2) roof(run, first, rowX ? run.length : 1, rowZ ? run.length : 1);
      }
    } else if (shared && blocks.length && group.every(b => levelWith(b, group[0]))) {
      const xs = group.map(b => b.gridX), zs = group.map(b => b.gridZ);
      const x = Math.min(...xs), z = Math.min(...zs);
      const width = Math.max(...xs) - x + 1, depth = Math.max(...zs) - z + 1;
      if (width * depth === group.length && Math.max(width, depth) <= 5) {
        roof(group, byCell.get(key(x, z))!, width, depth);
      }
    }
    for (const b of blocks) {
      const quad = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dz]) => byCell.get(key(b.gridX + dx, b.gridZ + dz))!);
      if (quad.some(q => q.storeys || top(q) !== top(b) || gardenUsed.has(q.id))) continue;
      if (shared && quad.every(q => q.level === b.level)) {
        roof(quad, b, 2, 2);
        continue;
      }
      quad.forEach(q => gardenUsed.add(q.id));
      gardens.add(b.id);
    }

    // A building of several modules gets one focal point per level roof
    // instead of one per module, also around a courtyard. Level roofs are
    // taken in reading order. The Mondarkaden keep their own centre.
    const tops = new Set(group.map(top));
    if (shared && type === 'pastel_house' && group.length > 1 && !moonRow) {
      const highest = Math.max(...tops);
      const neighbour = (b: PlacedBuilding, dx: number, dz: number) => byCell.get(key(b.gridX + dx, b.gridZ + dz));
      // Sides where a taller module of the building rises beside this roof.
      const tallerSides = (b: PlacedBuilding) => sides.flatMap(([dx, dz], i) => {
        const n = neighbour(b, dx, dz);
        return n && top(n) > top(b) && levelOf(n.gridX, n.gridZ) < top(b) ? [i] : [];
      });
      const seen = new Set<string>();
      for (const first of [...group].sort((a, b) => a.gridZ - b.gridZ || a.gridX - b.gridX)) {
        if (seen.has(first.id) || gardenUsed.has(first.id)) continue;
        seen.add(first.id);
        const level = [first];
        for (let i = 0; i < level.length; i++) {
          for (const [dx, dz] of sides) {
            const n = neighbour(level[i], dx, dz);
            if (!n || seen.has(n.id) || gardenUsed.has(n.id) || top(n) !== top(first)) continue;
            seen.add(n.id);
            level.push(n);
          }
        }
        // The focal point sits nearest the middle of the level roof; ties keep reading order.
        const mx = level.reduce((sum, b) => sum + b.gridX, 0) / level.length;
        const mz = level.reduce((sum, b) => sum + b.gridZ, 0) / level.length;
        const lead = [...level].sort((a, b) => a.gridZ - b.gridZ || a.gridX - b.gridX)
          .filter(b => !tallerSides(b).length)
          .reduce<PlacedBuilding | undefined>((best, b) => !best ||
            Math.hypot(b.gridX - mx, b.gridZ - mz) < Math.hypot(best.gridX - mx, best.gridZ - mz) - 1e-6 ? b : best, undefined);
        for (const b of level) {
          this.contexts.get(b.id)!.stepRoof = {
            overlooked: top(b) < highest, bench: tallerSides(b)[0] ?? -1, lead: b === lead
          };
        }
      }
    }

    const cornerUsed = new Set<string>();
    for (const b of group) {
      const ctx = this.contexts.get(b.id)!;
      ctx.ensemble = { ...ensemble };
      // x + 2z mod 4 differs for all four grid neighbours
      if (group.length >= 3) ctx.colorSlot = (b.gridX + 2 * b.gridZ) & 3;
      const own = levelOf(b.gridX, b.gridZ);
      let courtMask = 0;
      sides.forEach(([dx, dz, side]) => { if (court.has(key(b.gridX + dx, b.gridZ + dz))) courtMask |= side; });
      if (courtMask) ctx.courtMask = courtMask;
      const arcade = rowArcade | courtMask;
      if (arcade) ctx.arcadeMask = arcade;
      if (moonRow) ctx.moonArcade = { front: Math.log2(rowArcade), centre: b.id === moonCentre };
      if ((courtMask & S) && free(b.gridX, b.gridZ + 1) && levelOf(b.gridX, b.gridZ + 1) === own) ctx.courtFountain = true;
      if (gardens.has(b.id)) ctx.roofGarden = true;
      if (group.length >= 3) {
        for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
          const x = b.gridX + dx, z = b.gridZ + dz;
          if (has(x, z) || court.has(key(x, z)) || cornerUsed.has(key(x, z))) continue;
          if (!has(x, b.gridZ) || !has(b.gridX, z) || !free(x, z) || levelOf(x, z) !== own) continue;
          cornerUsed.add(key(x, z));
          (ctx.cornerGardens ??= []).push([dx, dz]);
        }
      }
    }

    // Wall tone per house: the ensemble's tone, unless the house was clicked to another one.
    // Every click moves it on through the tones its direct neighbours don't wear.
    const tones = wallColors();
    const toneOf = new Map(group.map(b => [b.id, ensembleWallColor(seed, this.contexts.get(b.id)!.colorSlot)]));
    for (const b of group) {
      const shift = b.colorShift ?? 0;
      if (!shift) continue;
      const near = new Set<number>();
      for (const [dx, dz] of sides) {
        const n = byCell.get(key(b.gridX + dx, b.gridZ + dz));
        if (n) near.add(toneOf.get(n.id)!);
      }
      const own = toneOf.get(b.id)!;
      const choices = tones.filter(t => t !== own && !near.has(t));
      if (choices.length) toneOf.set(b.id, choices[(shift - 1) % choices.length]);
    }
    for (const b of group) this.contexts.get(b.id)!.wallTone = toneOf.get(b.id);
  }
}

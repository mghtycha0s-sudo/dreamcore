import * as THREE from 'three';
import {
  GRID_SIZE,
  TERRACE_STEP,
  type PlacedBuilding,
  type WorldData,
  cellIndex,
  gridToWorldCenter,
  isInsideGrid,
  storeyType,
  terraceTopY
} from '../state/worldState';
import { getBuildingDefinition, getEffectiveFootprint, isPathTile, isWalkableTile } from './buildingRegistry';
import { PAVING_HEIGHT } from './builders/buildingBuilders';
import { createRng } from '../utils/prng';
import type { RailLine, SeatAnchor } from './seats';
import { isCoasterTrack } from './coasterNetwork';
import { RAIL_STATION, RAIL_TRACK, isRailCrossing } from './railNetwork';
import { POOL_TILE, isSlideTrack } from './slideNetwork';
import type { StationPaths } from './stationPaths';
import { seatKind, seatView } from './rides/rideProfiles';

// ---------------------------------------------------------------------------
// Träumer: faceless pastel figures who live in some of the houses and now and
// then step outside. They walk the dream paths to a shop, a park or a quiet
// sight and drift home again; at night most stay in, a rare sleepwalker
// wanders with a faintly glowing head.
//
// Simulation (who goes where, on which tiles) is separate from drawing: two
// instanced meshes (bodies, heads) take the positions every frame.
// ---------------------------------------------------------------------------

const MAX_FIGURES = 120;
const WALK_SPEED = 0.42;      // world units per second
const FIGURE_SCALE = 1;
/** Size of figures sitting in a ride seat (coaster car, horse, gondola seat, swing, cup). */
const RIDER_SCALE = 1.45;
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

// Soft, slightly unusual names: no one in Haven quite remembers where they came from.
const NAMES = [
  'Mira', 'Ilo', 'Fenna', 'Oskar', 'Luma', 'Ines', 'Tove', 'Juno', 'Nils', 'Elva', 'Rune', 'Liv',
  'Ada', 'Moritz', 'Selma', 'Kaspar', 'Wanda', 'Emil', 'Nora', 'Leo', 'Ronja', 'Theo', 'Smilla', 'Arvid',
  'Lotte', 'Bela', 'Yuna', 'Fritzi', 'Odin', 'Malu', 'Jette', 'Pim', 'Henni', 'Ivo', 'Lene', 'Otto'
];

const CLOTHES = [0xf3a7bb, 0xa9dcc0, 0xc9b6e4, 0xeccb6a, 0xf5ad84, 0x9fc6e8, 0xe98fae, 0xf6ead6];

type DestKind = 'shop' | 'stand' | 'park' | 'sight' | 'water';

/** Open-air counters: Träumer stand in front for a moment instead of going in. */
const STANDS = new Set(['park_snack', 'park_candyfloss']);

interface Spot {
  /** Path tile the figure stands on. */
  node: number;
  /** Where on that tile it stands (towards the building). */
  x: number;
  z: number;
  /** Where it looks / vanishes into. */
  faceX: number;
  faceZ: number;
}

interface Destination extends Spot {
  kind: DestKind;
  id: string;
  /** What the place is called in the info card, e.g. "Café" or "Karussell". */
  label: string;
}

/** Names a building for the info card: where someone lives and what a place is. */
export type BuildingLabeler = (b: PlacedBuilding) => { place: string; home: string };

export interface DreamerInfo {
  name: string;
  activity: string;
  home: string;
  mood: string;
  atHome: boolean;
  following: boolean;
}

interface Home extends Spot {
  /** Building id plus resident number: one key per resident. */
  key: string;
  /** Trampled way across the meadow: from the front door to the tile before the path. */
  approach?: { x: number; z: number }[];
  label: string;
}

/** What the camera needs to look through a Träumer's eyes; one reused object. */
export interface EyeView {
  /** Eye point in world space, where the hidden head would be. */
  position: THREE.Vector3;
  /** Facing as a Träumer heading: atan2 of the forward x and z. */
  heading: number;
  /** On a ride: the share of the seat's pitch and bank the camera follows (radians). */
  pitch: number;
  roll: number;
  /** On foot: smooth stair steps; on a seat the eye rides exactly with it. */
  grounded: boolean;
  /** Walking along a route: the view may drift back to the way ahead. */
  moving: boolean;
  /** Gone indoors or home: the camera has to let go. */
  gone: boolean;
}

type State = 'home' | 'walking' | 'visiting' | 'entering' | 'leaving'
  | 'seated' | 'boarding' | 'alighting' | 'queued' | 'sliding' | 'platform';

/** A journey by train: walk to one station, ride to another, walk on from there. */
interface Trip {
  line: RailLine;
  from: number;
  to: number;
  board: Destination;
  final: Destination | Home;
  /** Arrival count when it climbed in; set once aboard. */
  boardedAt?: number;
}

/** A water slide in world space, from the launch deck down into the pool. */
interface SlideRide { points: THREE.Vector3[]; at: number[]; length: number }

interface Dreamer {
  name: string;
  home: Home;
  /** Where it was last drawn, for picking and the camera. */
  px: number;
  py: number;
  pz: number;
  /** Night has fallen: already turned for home. */
  headingHome: boolean;
  /** Chair, bench or ride seat currently taken. */
  seat: SeatAnchor | null;
  /** What reaching the end of the route means. */
  afterWalk: 'arrive' | 'sit' | 'stand' | 'board';
  /** Lap of a station ride it climbed in on; gets out once the train is back. */
  lap?: number;
  /** On a water slide: distance travelled (negative while still climbing the tower). */
  slideDist?: number;
  slide?: SlideRide;
  trip?: Trip;
  color: THREE.Color;
  /** Personal lane offset so figures on one path don't overlap. */
  laneX: number;
  laneZ: number;
  speed: number;
  state: State;
  timer: number;
  route: { x: number; z: number }[];
  routeIndex: number;
  target: Destination | Home | null;
  stops: number;
  sleepwalker: boolean;
  x: number;
  z: number;
  heading: number;
  phase: number;
  fade: number;
}

/** Smooth 0..1 step. */
function smooth(a: number, b: number, t: number): number {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

export interface DreamerStats {
  residents: number;
  outside: number;
}

/** Who belongs to a building and who is using it right now. */
export interface Occupancy {
  residents: number;
  atHome: number;
  /** Gone into the shop. */
  inside: number;
  /** On a chair or bench. */
  seated: number;
  /** Getting into, on or out of a ride seat. */
  riding: number;
  queued: number;
  /** Standing by it, looking. */
  visiting: number;
}

export class DreamerSystem {
  readonly root = new THREE.Group();

  private bodies: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private headMaterial: THREE.MeshStandardMaterial;

  private walkable = new Uint8Array(GRID_SIZE * GRID_SIZE);
  private nodeHeight = new Float32Array(GRID_SIZE * GRID_SIZE);
  private levels: number[] = [];
  /** Bridge tiles: span axis 'x' | 'z', base height. */
  private bridges = new Map<number, { axis: 'x' | 'z'; base: number }>();
  /** Path tiles with a stair flight towards a side (bitmask N=1, E=2, S=4, W=8). */
  private stairs = new Map<number, number>();
  private homes: Home[] = [];
  private seatsById = new Map<string, SeatAnchor[]>();
  private taken = new Map<SeatAnchor, Dreamer>();
  private queues = new Map<string, Dreamer[]>();
  private slides = new Map<string, SlideRide>();
  private rails: RailLine[] = [];
  private stationSpots = new Map<string, Destination>();
  private lastLaunch = new Map<string, number>();
  private clock = 0;
  private seatPos = new THREE.Vector3();
  private selected: Dreamer | null = null;
  /** The Träumer the player looks through; its own figure is not drawn. */
  private eye: Dreamer | null = null;
  /** Draw the watched Träumer after all: the camera looks on from behind. */
  private eyeShown = false;
  /** The player's own figure, for the third-person walk camera. */
  private player: THREE.Group;
  /** The seat the player rides in, if any. */
  private playerSeat: SeatAnchor | null = null;
  private eyeView: EyeView = { position: new THREE.Vector3(), heading: 0, pitch: 0, roll: 0, grounded: true, moving: false, gone: true };
  private static readonly EYE_LOCAL = new THREE.Vector3(0, 0.172, 0.022);
  private hovered: Dreamer | null = null;
  private hoverMarker: THREE.Mesh;
  private following = false;
  private marker: THREE.Mesh;
  private pickPoint = new THREE.Vector3();
  private slideAhead = new THREE.Vector3();
  private seatDir = new THREE.Vector3();
  private destinations: Destination[] = [];
  /** Destinations with a ride seat: coaster, carousel, wheel, flat rides. */
  private rideCount = 0;
  private dreamers: Dreamer[] = [];

  private activity = 1;
  private night = 0;
  private rng = createRng(90210);

  private dummy = new THREE.Object3D();
  private headDummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();

  constructor() {
    const body = new THREE.CapsuleGeometry(0.034, 0.07, 4, 10);
    body.translate(0, 0.069, 0);
    // A soft, slightly widening robe
    const pos = body.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const flare = 1 + Math.max(0, 0.07 - y) * 2.4;
      pos.setX(i, pos.getX(i) * flare);
      pos.setZ(i, pos.getZ(i) * flare);
    }
    body.computeVertexNormals();
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    this.bodies = new THREE.InstancedMesh(body, bodyMaterial, MAX_FIGURES);
    this.bodies.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FIGURES * 3), 3);

    // Faceless head: a smooth pale egg, glowing faintly after dusk
    const head = new THREE.SphereGeometry(0.03, 14, 10);
    head.scale(1, 1.12, 1);
    this.headMaterial = new THREE.MeshStandardMaterial({
      color: 0xf8efe6, roughness: 0.6, emissive: new THREE.Color(0xffd9f0), emissiveIntensity: 0
    });
    this.heads = new THREE.InstancedMesh(head, this.headMaterial, MAX_FIGURES);

    // Soft glowing ring under the selected Träumer
    this.marker = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.009, 8, 32).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffd2ec, transparent: true, opacity: 0.9, depthWrite: false })
    );
    this.marker.visible = false;
    this.marker.renderOrder = 3;
    this.root.add(this.marker);
    this.hoverMarker = new THREE.Mesh(
      this.marker.geometry,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false })
    );
    this.hoverMarker.visible = false;
    this.hoverMarker.renderOrder = 3;
    this.root.add(this.hoverMarker);

    // The player: a Träumer like the others, in pale lavender, only seen in third person
    this.player = new THREE.Group();
    const playerBody = new THREE.Mesh(body, new THREE.MeshStandardMaterial({ color: 0xe4dcff, roughness: 0.85 }));
    const playerHead = new THREE.Mesh(head, this.headMaterial);
    playerHead.position.y = 0.17;
    playerBody.castShadow = playerHead.castShadow = true;
    this.player.add(playerBody, playerHead);
    this.player.visible = false;
    this.root.add(this.player);

    for (const mesh of [this.bodies, this.heads]) {
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(mesh);
    }
  }

  // -------------------------------------------------------------------------
  // World → walkable graph, homes and destinations
  // -------------------------------------------------------------------------

  private stationPaths!: StationPaths;

  rebuild(data: Readonly<WorldData>, stationPaths: StationPaths, labelOf: BuildingLabeler = b => ({ place: b.type, home: b.type })): void {
    const N = GRID_SIZE * GRID_SIZE;
    this.stationPaths = stationPaths;
    this.stationSpots.clear();
    this.walkable.fill(0);
    this.bridges.clear();
    this.stairs.clear();
    this.levels = data.levelMask;
    const owner = new Map<number, PlacedBuilding>();
    for (const b of data.buildings) {
      const def = getBuildingDefinition(b.type);
      if (!def) continue;
      const fp = getEffectiveFootprint(def, b.rotation);
      for (let dz = 0; dz < fp.d; dz++) for (let dx = 0; dx < fp.w; dx++) {
        const x = b.gridX + dx, z = b.gridZ + dz;
        if (!isInsideGrid(x, z)) continue;
        const i = cellIndex(x, z);
        owner.set(i, b);
        if (isWalkableTile(def, b.rotation, dx, dz) || isPathTile(b) || stationPaths.hallDoors.has(i) || stationPaths.stations.has(i)) {
          this.walkable[i] = 1;
          if (b.type === 'dream_bridge') {
            this.bridges.set(i, { axis: b.rotation % 2 ? 'x' : 'z', base: (data.levelMask[i] ?? 0) * TERRACE_STEP });
          }
        }
      }
    }
    const level = (i: number) => data.levelMask[i] ?? 0;
    for (let i = 0; i < N; i++) {
      if (!this.walkable[i]) continue;
      this.nodeHeight[i] = this.bridges.has(i) ? this.bridges.get(i)!.base + 0.32 :
        terraceTopY(level(i)) + (stationPaths.stations.get(i)?.deckHeight ?? PAVING_HEIGHT);
      const gx = i % GRID_SIZE, gz = Math.floor(i / GRID_SIZE);
      let mask = 0;
      SIDES.forEach(([dx, dz], side) => {
        const x = gx + dx, z = gz + dz;
        if (!isInsideGrid(x, z)) return;
        const j = cellIndex(x, z);
        if (this.walkable[j] && level(j) - level(i) === 1 &&
          isPathTile(owner.get(i)) && isPathTile(owner.get(j)) &&
          !isRailCrossing(owner.get(i)) && !isRailCrossing(owner.get(j))) mask |= 1 << side;
      });
      if (mask) this.stairs.set(i, mask);
    }

    // Homes and destinations: buildings with a path tile on the same level beside them
    const spotFor = (b: PlacedBuilding): Spot | null => {
      const def = getBuildingDefinition(b.type)!;
      const fp = getEffectiveFootprint(def, b.rotation);
      const own = level(cellIndex(b.gridX, b.gridZ));
      const node = cellIndex(b.gridX, b.gridZ);
      const station = stationPaths.stations.get(node);
      if (station) {
        if (!stationPaths.edges[node]) return null;
        const c = gridToWorldCenter(b.gridX, b.gridZ);
        const [dx, dz] = SIDES[station.platformSide];
        return { node, x: c.x + dx * 0.30, z: c.z + dz * 0.30, faceX: c.x, faceZ: c.z };
      }
      // A bench on a path is reached from its own tile
      if (b.type === 'park_bench' && isPathTile(b)) {
        const c = gridToWorldCenter(b.gridX, b.gridZ);
        const [fx, fz] = SIDES[(2 + b.rotation) % 4];
        return { node: cellIndex(b.gridX, b.gridZ), x: c.x, z: c.z, faceX: c.x - fx, faceZ: c.z - fz };
      }
      const candidates: Spot[] = [];
      // Stands and benches are approached from the front where a path leads there
      const stand = STANDS.has(b.type);
      const front = stand || b.type === 'park_bench' || b.type === RAIL_STATION ? SIDES[(2 + b.rotation) % 4] : undefined;
      const fronts: Spot[] = [];
      for (let dz = 0; dz < fp.d; dz++) for (let dx = 0; dx < fp.w; dx++) {
        const cx = b.gridX + dx, cz = b.gridZ + dz;
        for (const [sx, sz] of SIDES) {
          const x = cx + sx, z = cz + sz;
          if (!isInsideGrid(x, z)) continue;
          const j = cellIndex(x, z);
          if (!this.walkable[j] || owner.get(j) === b || (!this.bridges.has(j) && level(j) !== own)) continue;
          if (stationPaths.stations.has(j) || stationPaths.hallDoors.has(j)) continue;
          const gate = owner.get(j);
          if ((gate?.type === 'park_gate' || gate?.type === 'park_entrance') &&
            (sx !== 0) !== Boolean(gate.rotation % 2)) continue;
          const c = gridToWorldCenter(x, z);
          // Right up to the counter of a stand
          const reach = stand ? 0.46 : 0.34;
          const spot = { node: j, x: c.x - sx * reach, z: c.z - sz * reach, faceX: c.x - sx, faceZ: c.z - sz };
          candidates.push(spot);
          if (front && sx === front[0] && sz === front[1]) fronts.push(spot);
        }
      }
      const choice = fronts.length ? fronts : candidates;
      if (!choice.length) return null;
      return choice[(b.seed >>> 0) % choice.length];
    };

    this.homes = [];
    this.destinations = [];
    const isHome = (b: PlacedBuilding) => b.type === 'pastel_house' || Boolean(b.storeys?.includes('pastel_house'));
    const homeSpots = new Map<PlacedBuilding, Spot>();
    const inner: PlacedBuilding[] = [];
    for (const b of data.buildings) {
      const def = getBuildingDefinition(b.type);
      // Fences and lanterns are scenery, not something to go and visit
      if (!def || def.isWalkable || b.type === 'park_fence' || b.type === 'park_lantern') continue;
      // Track pieces are part of a ride; its station or tower is where one goes
      if (isCoasterTrack(b.type) || isSlideTrack(b.type) || b.type === RAIL_TRACK) continue;
      const ground = storeyType(b, 0);
      const counters = stationPaths.counterSides.get(cellIndex(b.gridX, b.gridZ)) ?? 0;
      SIDES.forEach(([dx, dz], side) => {
        if (!(counters & (1 << side))) return;
        const x = b.gridX + dx, z = b.gridZ + dz, node = cellIndex(x, z);
        if (!stationPaths.edges[node]) return;
        const layout = stationPaths.stations.get(node)!;
        const c = gridToWorldCenter(x, z);
        const [fx, fz] = SIDES[layout.platformSide];
        const lateral = dx * fx + dz * fz === 0;
        this.destinations.push({ node, x: c.x - dx * 0.39 + (lateral ? fx * 0.21 : 0),
          z: c.z - dz * 0.39 + (lateral ? fz * 0.21 : 0), faceX: c.x - dx, faceZ: c.z - dz,
          id: b.id, label: 'Bahnsteigschalter', kind: 'stand' });
      });
      const kind: DestKind | null = ground === 'market_shop' ? 'shop'
        : STANDS.has(b.type) ? 'stand'
        : b.type === 'park_bench' ? 'sight'
        : b.type === POOL_TILE ? null
        : def.category === 'park' || def.category === 'pool' ? 'park'
        : def.category === 'water' ? 'water'
        : b.type === 'pastel_house' || b.type === 'glass_hall' || def.category === 'nature' && b.type !== 'blossom_tree' ? null
        : 'sight';
      if (!isHome(b) && !kind) continue;
      const spot = spotFor(b);
      if (spot && isHome(b)) homeSpots.set(b, spot);
      else if (!spot && isHome(b)) inner.push(b);
      if (spot && b.type === RAIL_STATION) {
        // Stations are where trips start and end, not places to go and look at
        this.stationSpots.set(b.id, { ...spot, kind: 'sight', id: b.id, label: labelOf(b).place });
        continue;
      }
      if (spot && kind) this.destinations.push({ ...spot, kind, id: b.id, label: labelOf(b).place });
    }

    // Houses inside a block use the front door of the nearest house in their
    // group that reaches a path (through the connected modules).
    for (const b of inner) {
      const seen = new Set<PlacedBuilding>([b]);
      let frontier = [b];
      for (let depth = 0; depth < 8 && frontier.length && !homeSpots.has(b); depth++) {
        const next: PlacedBuilding[] = [];
        for (const f of frontier) {
          for (const [sx, sz] of SIDES) {
            const x = f.gridX + sx, z = f.gridZ + sz;
            if (!isInsideGrid(x, z)) continue;
            const n = owner.get(cellIndex(x, z));
            if (!n || seen.has(n) || !isHome(n)) continue;
            seen.add(n);
            const spot = homeSpots.get(n);
            if (spot && !homeSpots.has(b)) homeSpots.set(b, spot);
            next.push(n);
          }
        }
        frontier = next;
      }
    }

    // Houses out in the meadow: a short trampled way to the nearest path
    const approaches = new Map<PlacedBuilding, { x: number; z: number }[]>();
    for (const b of inner) {
      if (homeSpots.has(b)) continue;
      const start = cellIndex(b.gridX, b.gridZ);
      const own = level(start);
      const prev = new Map<number, number>([[start, start]]);
      let frontier = [start];
      let goal = -1;
      for (let depth = 0; depth < 4 && frontier.length && goal < 0; depth++) {
        const next: number[] = [];
        for (const i of frontier) {
          const gx = i % GRID_SIZE, gz = Math.floor(i / GRID_SIZE);
          for (const [sx, sz] of SIDES) {
            const x = gx + sx, z = gz + sz;
            if (!isInsideGrid(x, z)) continue;
            const j = cellIndex(x, z);
            if (prev.has(j) || level(j) !== own || data.waterMask[j]) continue;
            if (this.walkable[j] && !this.bridges.has(j) && !stationPaths.stations.has(j) && !stationPaths.hallDoors.has(j)) { prev.set(j, i); goal = j; break; }
            if (owner.has(j)) continue;
            prev.set(j, i);
            next.push(j);
          }
          if (goal >= 0) break;
        }
        frontier = next;
      }
      if (goal < 0) continue;
      const cells: number[] = [];
      for (let i = prev.get(goal)!; i !== start; i = prev.get(i)!) cells.push(i);
      cells.reverse();
      const centre = (i: number) => gridToWorldCenter(i % GRID_SIZE, Math.floor(i / GRID_SIZE));
      const home = centre(start);
      const first = centre(cells[0] ?? goal);
      const dx = Math.sign(first.x - home.x), dz = Math.sign(first.z - home.z);
      const last = centre(cells.length ? cells[cells.length - 1] : start);
      const g = centre(goal);
      const ex = Math.sign(last.x - g.x), ez = Math.sign(last.z - g.z);
      homeSpots.set(b, { node: goal, x: g.x + ex * 0.34, z: g.z + ez * 0.34, faceX: home.x, faceZ: home.z });
      approaches.set(b, [{ x: home.x + dx * 0.42, z: home.z + dz * 0.42 }, ...cells.map(centre)]);
    }

    // One resident per house, two in houses of three storeys or more
    for (const [b, spot] of homeSpots) {
      const count = b.level >= 3 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        this.homes.push({ ...spot, key: `${b.id}#${k}`, approach: approaches.get(b), label: labelOf(b).home });
      }
    }

    this.rideCount = this.destinations.filter(t => this.seatsById.get(t.id)?.some(s => s.pose !== 'sit')).length;
    this.syncResidents();
  }

  /** Keeps residents whose home still stands; houses that just got a path may gain one. */
  private syncResidents(): void {
    const homeByKey = new Map(this.homes.map(h => [h.key, h]));
    const kept = this.dreamers.filter(d => homeByKey.has(d.home.key));
    for (const d of kept) {
      d.home = homeByKey.get(d.home.key)!;
      // Routes may cross tiles that changed: send walkers straight home.
      if (d.state !== 'home') this.sendHome(d, true);
    }
    const housed = new Set(kept.map(d => d.home.key));
    for (const home of this.homes) {
      if (housed.has(home.key) || kept.length >= MAX_FIGURES) continue;
      const r = createRng(hash(home.key));
      kept.push({
        name: NAMES[Math.floor(r() * NAMES.length)],
        px: 0, py: 0, pz: 0,
        headingHome: false,
        home,
        seat: null,
        afterWalk: 'arrive',
        color: new THREE.Color(CLOTHES[Math.floor(r() * CLOTHES.length)]),
        laneX: (r() - 0.5) * 0.26,
        laneZ: (r() - 0.5) * 0.26,
        speed: WALK_SPEED * (0.8 + r() * 0.4),
        state: 'home',
        timer: 4 + r() * 60,
        route: [],
        routeIndex: 0,
        target: null,
        stops: 0,
        sleepwalker: false,
        x: home.x, z: home.z,
        heading: 0,
        phase: r() * 10,
        fade: 0
      });
    }
    this.dreamers = kept;
    if (this.selected && !kept.includes(this.selected)) this.select(null);
    if (this.eye && !kept.includes(this.eye)) {
      this.eye = null;
      this.eyeView.gone = true;
    }
  }

  // -------------------------------------------------------------------------
  // Mood → how many go out
  // -------------------------------------------------------------------------

  /** Chairs, benches and ride seats per building id; call before rebuild(). */
  /** Water slides per building id (tower or fixed slide), as world-space polylines. */
  setSlides(slides: Map<string, THREE.Vector3[]>): void {
    this.slides.clear();
    for (const [id, points] of slides) {
      const at = [0];
      for (let i = 1; i < points.length; i++) at.push(at[i - 1] + points[i].distanceTo(points[i - 1]));
      this.slides.set(id, { points, at, length: at[at.length - 1] });
    }
  }

  setRails(lines: RailLine[]): void {
    this.rails = lines;
    for (const d of this.dreamers) d.trip = undefined;
  }

  setSeats(seats: Map<string, SeatAnchor[]>): void {
    this.playerSeat = null;
    this.seatsById = seats;
    this.taken.clear();
    this.queues.clear();
    for (const d of this.dreamers) {
      d.seat = null;
      d.afterWalk = 'arrive';
    }
  }

  /** timeOfDay 0 = Morgen … 0.5 = Dämmerung … 1 = Tiefe Nacht. */
  setLook(timeOfDay: number, night: number): void {
    this.activity = 1 - smooth(0.55, 0.85, timeOfDay);
    this.night = night;
    this.headMaterial.emissiveIntensity = night * 0.9;
  }

  /** True while at least one figure is drawn this frame (and so casts a moving shadow). */
  hasVisibleFigures(): boolean {
    return this.bodies.count > 0;
  }

  getStats(): DreamerStats {
    return { residents: this.dreamers.length, outside: this.dreamers.filter(d => d.state !== 'home').length };
  }

  /** Counted when asked; null if nobody lives there and nobody is there. */
  occupancy(buildingId: string): Occupancy | null {
    const count: Occupancy = {
      residents: 0, atHome: 0, inside: 0, seated: 0, riding: 0, queued: 0, visiting: 0
    };
    const homePrefix = `${buildingId}#`;
    for (const d of this.dreamers) {
      if (d.home.key.startsWith(homePrefix)) {
        count.residents++;
        if (d.state === 'home') count.atHome++;
      }
      const t = d.target;
      if (d.state === 'home' || !t || !('id' in t) || t.id !== buildingId) continue;
      switch (d.state) {
        case 'boarding':
        case 'alighting':
        case 'sliding':
          count.riding++;
          break;
        case 'seated':
          if (d.seat?.pose === 'sit') count.seated++;
          else count.riding++;
          break;
        case 'queued':
        case 'platform':
          count.queued++;
          break;
        case 'visiting':
          if (t.kind === 'shop' && d.fade <= 0) count.inside++;
          else count.visiting++;
          break;
      }
    }
    return Object.values(count).some(n => n > 0) ? count : null;
  }

  /** Only some are out at once: about one in four residents, between three and sixteen. */
  private maxOutside(): number {
    // Fairground rides pull a few extra people out of their houses
    const rides = Math.min(6, this.rideCount * 1.5);
    const day = Math.max(3, Math.min(16, Math.round(this.dreamers.length / 4))) + Math.round(rides);
    return this.activity > 0.2 ? Math.round(day * (0.4 + 0.6 * this.activity)) : 1;
  }

  // -------------------------------------------------------------------------
  // Simulation
  // -------------------------------------------------------------------------

  update(dt: number, elapsed: number): void {
    this.clock = elapsed;
    let outside = 0;
    for (const d of this.dreamers) if (d.state !== 'home') outside++;
    const limit = this.maxOutside();

    const nightfall = this.activity < 0.2;
    for (const d of this.dreamers) {
      if (!nightfall) d.headingHome = false;
      else if (!d.sleepwalker && d.state !== 'home' && !d.headingHome) {
        // Night falls: finish quickly and turn for home
        d.headingHome = true;
        if (d.state === 'walking' && d.target !== d.home && d.afterWalk === 'arrive') this.sendHome(d, false);
        else if (d.trip?.final !== d.home) d.timer = Math.min(d.timer, 1 + this.rng() * 2);
        d.stops = 1;
      }
      switch (d.state) {
        case 'home':
          d.timer -= dt;
          if (d.timer <= 0) {
            d.timer = 12 + this.rng() * 50 / Math.max(0.25, this.activity);
            if (outside < limit && this.goOut(d)) outside++;
          }
          break;
        case 'leaving':
          d.fade = Math.min(1, d.fade + dt * 2.5);
          if (d.fade >= 1) d.state = 'walking';
          break;
        case 'walking':
          this.walk(d, dt);
          break;
        case 'visiting':
          d.timer -= dt;
          if (d.timer <= 0) this.nextStop(d);
          break;
        case 'boarding':
          // Vanishes at the ride's entrance, reappears in the seat
          d.fade -= dt * 2.5;
          if (d.fade <= 0) {
            d.fade = 0;
            d.state = 'seated';
            // Long enough that the next visitors arrive while someone is still aboard
            d.timer = d.seat?.pose === 'pod' ? 28 + this.rng() * 14 : 22 + this.rng() * 12;
          }
          break;
        case 'seated':
          if (d.seat && d.seat.pose !== 'sit') d.fade = Math.min(1, d.fade + dt * 2.5);
          d.timer -= dt;
          if (d.trip?.boardedAt !== undefined) {
            // On the train: out at the station it was going to
            const { line, to, boardedAt } = d.trip;
            if (line.docked() === to && line.arrivals() !== boardedAt) this.alightTrain(d);
          } else if (d.seat?.gate) {
            // Station ride: out only when the train has done its lap and stands at the platform
            if (d.seat.gate.docked() && d.seat.gate.lap() > (d.lap ?? 0)) this.leaveSeat(d);
          } else if (d.timer <= 0) this.leaveSeat(d);
          break;
        case 'alighting':
          d.fade -= dt * 2.5;
          if (d.fade <= 0) {
            d.fade = 0;
            this.release(d);
            const t = d.target!;
            d.x = t.x;
            d.z = t.z;
            this.nextStop(d);
          }
          break;
        case 'platform': {
          const trip = d.trip;
          if (!trip) {
            this.nextStop(d);
            break;
          }
          d.timer -= dt;
          const seat = trip.line.boarding() === trip.from ? trip.line.seats.find(s => !this.taken.has(s)) : undefined;
          if (seat) {
            // The train is in: along the platform to a free seat
            this.taken.set(seat, d);
            d.seat = seat;
            const p = this.seatWorld(seat);
            d.route = [...this.platformStep(trip.board, p.x, p.z), { x: p.x, z: p.z }];
            d.routeIndex = 0;
            d.afterWalk = 'board';
            d.state = 'walking';
          } else if (d.timer <= 0) {
            d.trip = undefined;
            this.nextStop(d);
          } else {
            const t = trip.board;
            d.x = t.x + d.laneX * 1.6;
            d.z = t.z + d.laneZ * 1.6;
            d.heading = Math.atan2(t.faceX - d.x, t.faceZ - d.z);
          }
          break;
        }
        case 'sliding': {
          const ride = d.slide!;
          const start = ride.points[0].y;
          const y = d.slideDist! < 0 ? start : this.slidePoint(ride, d.slideDist!).y;
          // Up the tower stairs out of sight, then faster the further down
          d.slideDist! += dt * (d.slideDist! < 0 ? 1 : 0.55 + 1.5 * Math.sqrt(Math.max(0, start - y)));
          d.fade = d.slideDist! < 0 ? 0 : 1;
          if (d.slideDist! >= ride.length) {
            // Splash: sink into the pool, then out again at the tower
            const end = ride.points[ride.points.length - 1];
            d.x = end.x;
            d.z = end.z;
            d.slide = undefined;
            d.state = 'alighting';
          }
          break;
        }
        case 'queued': {
          const t = d.target as Destination;
          const line = this.queues.get(t.id) ?? [];
          const free = (this.seatsById.get(t.id) ?? []).find(s => s.pose !== 'sit' && !this.taken.has(s) && this.canBoard(s));
          d.timer -= dt;
          if (this.slides.has(t.id) && line[0] === d && this.slideReady(t.id)) {
            line.shift();
            this.startSlide(d, t.id);
          } else if (free && line[0] === d) {
            line.shift();
            this.takeSeat(d, free);
          } else if (d.timer <= 0) {
            this.release(d);
            this.nextStop(d);
          } else {
            // Line up behind the entrance, away from the ride
            const i = Math.max(0, line.indexOf(d));
            const bx = t.x - t.faceX, bz = t.z - t.faceZ;
            const len = Math.hypot(bx, bz) || 1;
            d.x = t.x + (bx / len) * 0.15 * i + d.laneX * 0.3;
            d.z = t.z + (bz / len) * 0.15 * i + d.laneZ * 0.3;
            d.heading = Math.atan2(t.faceX - d.x, t.faceZ - d.z);
          }
          break;
        }
        case 'entering':
          d.fade -= dt * 2.5;
          if (d.fade <= 0) {
            d.fade = 0;
            if (d.target === d.home) {
              d.state = 'home';
              d.sleepwalker = false;
            } else {
              // Inside the shop for a while, then out again
              d.state = 'visiting';
              d.timer = 6 + this.rng() * 8;
            }
          }
          break;
      }
    }
    this.draw(elapsed);
  }

  private goOut(d: Dreamer): boolean {
    if (!this.destinations.length) return false;
    d.sleepwalker = this.activity < 0.2;
    d.stops = d.sleepwalker ? 1 : 1 + Math.floor(this.rng() * 2);
    if (!this.headTo(d, this.pickDestination(d))) return false;
    const way = d.home.approach;
    if (way) {
      // Out of the door and across the meadow to the path
      d.x = way[0].x;
      d.z = way[0].z;
      d.route.unshift(...way.slice(1), { x: d.home.x, z: d.home.z });
      const ahead = d.route[0];
      d.heading = Math.atan2(ahead.x - d.x, ahead.z - d.z);
    } else {
      d.x = d.home.x;
      d.z = d.home.z;
      d.heading = Math.atan2(d.home.x - d.home.faceX, d.home.z - d.home.faceZ);
    }
    d.fade = 0;
    d.state = 'leaving';
    return true;
  }

  private pickDestination(d: Dreamer): Destination | null {
    const weights: Record<DestKind, number> = d.sleepwalker
      ? { shop: 0, stand: 0, park: 1, sight: 3, water: 4 }
      : { shop: 4, stand: 3, park: 3, sight: 1.5, water: 1 };
    let total = 0;
    const options = this.destinations.filter(t => t !== d.target && weights[t.kind] > 0);
    const weight = (t: Destination) => weights[t.kind] * (d.sleepwalker ? 1 : this.rideAppeal(t));
    for (const t of options) total += weight(t);
    let roll = this.rng() * total;
    for (const t of options) {
      roll -= weight(t);
      if (roll <= 0) return t;
    }
    return options[0] ?? null;
  }

  /** Rides draw a crowd: popular once someone is aboard or waiting, so a running ride is rarely empty. */
  private rideAppeal(t: Destination): number {
    const seats = this.seatsById.get(t.id);
    if (!seats?.some(s => s.pose !== 'sit')) return 1;
    let aboard = this.queues.get(t.id)?.length ?? 0;
    for (const s of seats) if (this.taken.has(s)) aboard++;
    return 4 + Math.min(aboard, 5);
  }

  private headTo(d: Dreamer, target: Destination | Home | null): boolean {
    if (!target) return false;
    const from = d.state === 'home' ? d.home.node : this.nodeAt(d.x, d.z);
    d.trip = this.planTrip(d, from, target) ?? undefined;
    return this.routeTo(d, from, d.trip?.board ?? target);
  }

  /** Breadth-first walking distance from one tile to every other, -1 where it can't go. */
  private distances(from: number): Int32Array {
    const dist = new Int32Array(GRID_SIZE * GRID_SIZE).fill(-1);
    if (from < 0 || !this.walkable[from]) return dist;
    dist[from] = 0;
    const queue = [from];
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const gx = i % GRID_SIZE, gz = Math.floor(i / GRID_SIZE);
      for (let side = 0; side < 4; side++) {
        const [dx, dz] = SIDES[side];
        const x = gx + dx, z = gz + dz;
        if (!isInsideGrid(x, z)) continue;
        const j = cellIndex(x, z);
        if (!this.walkable[j] || dist[j] >= 0 || !(this.stationPaths.edges[i] & (1 << side))) continue;
        dist[j] = dist[i] + 1;
        queue.push(j);
      }
    }
    return dist;
  }

  /**
   * Takes the train when the walk is impossible or longer than walking to a
   * station, riding and walking on; now and then just for the ride.
   */
  private planTrip(d: Dreamer, from: number, target: Destination | Home): Trip | null {
    if (!this.rails.length || !this.stationSpots.size || from < 0) return null;
    const near = this.distances(from);
    const far = this.distances(target.node);
    let best: Trip | null = null, bestCost = Infinity;
    for (const line of this.rails) {
      const spots = line.stations.map(id => (id ? this.stationSpots.get(id) : undefined));
      spots.forEach((a, i) => {
        if (!a || near[a.node] < 0) return;
        spots.forEach((b, j) => {
          if (!b || i === j || a.node === b.node || far[b.node] < 0) return;
          const span = Math.abs(line.at[j] - line.at[i]);
          const ride = line.closed && line.at[j] < line.at[i] ? line.length - span : span;
          const cost = near[a.node] + far[b.node] + 6 + ride * 0.5;
          if (cost < bestCost) {
            bestCost = cost;
            best = { line, from: i, to: j, board: a, final: target };
          }
        });
      });
    }
    if (!best) return null;
    const direct = near[target.node];
    const whim = !d.headingHome && !d.sleepwalker && this.rng() < 0.4;
    return direct < 0 || bestCost < direct || (whim && bestCost < direct * 1.5 + 4) ? best : null;
  }

  private platformStep(spot: Spot, seatX: number, seatZ: number): { x: number; z: number }[] {
    const station = this.stationPaths.stations.get(spot.node);
    if (!station) return [];
    const [dx, dz] = SIDES[station.platformSide];
    const along = THREE.MathUtils.clamp((seatX - spot.x) * dz + (seatZ - spot.z) * dx, -0.44, 0.44);
    return [{ x: spot.x + dz * along, z: spot.z + dx * along }];
  }

  /** Off the train, then on foot from the station to where the trip was going. */
  private alightTrain(d: Dreamer): void {
    const trip = d.trip!;
    const id = trip.line.stations[trip.to];
    const spot = id ? this.stationSpots.get(id) : undefined;
    if (d.seat) {
      const p = this.seatWorld(d.seat);
      d.x = p.x;
      d.z = p.z;
    }
    this.release(d);
    d.trip = undefined;
    d.fade = 1;
    d.afterWalk = 'arrive';
    // Prefer the concourse when its exit actually leads on to the destination.
    let viaHall: number[] | undefined;
    const halls = spot && this.stationPaths.stations.get(spot.node)?.halls;
    if (spot && halls && spot.node !== trip.final.node) {
      SIDES.forEach(([dx, dz], side) => {
        if (!(halls & (1 << side))) return;
        const path = this.findPath(spot.node + dz * GRID_SIZE + dx, trip.final.node, spot.node);
        if (path && (!viaHall || path.length + 1 < viaHall.length)) viaHall = [spot.node, ...path];
      });
    }
    if (!spot || !this.routeTo(d, spot.node, trip.final, viaHall)) {
      this.sendHome(d, true);
      return;
    }
    d.route.unshift(...this.platformStep(spot, d.x, d.z), { x: spot.x, z: spot.z });
    d.state = 'walking';
  }

  private routeTo(d: Dreamer, from: number, target: Destination | Home, nodes = this.findPath(from, target.node)): boolean {
    if (!nodes) return false;
    d.route = nodes.map(i => {
      const c = gridToWorldCenter(i % GRID_SIZE, Math.floor(i / GRID_SIZE));
      const station = this.stationPaths.stations.get(i);
      if (station) {
        const [dx, dz] = SIDES[station.platformSide];
        c.x += dx * 0.30;
        c.z += dz * 0.30;
      }
      const lane = station || this.stationPaths.hallDoors.has(i) ? 0.3 : 1;
      return { x: c.x + d.laneX * lane, z: c.z + d.laneZ * lane };
    });
    d.route.push({ x: target.x, z: target.z });
    // Home across the meadow: back along the trampled way to the door
    if (target === d.home && d.home.approach) d.route.push(...[...d.home.approach].reverse());
    d.routeIndex = 0;
    d.target = target;
    return true;
  }

  private nextStop(d: Dreamer): void {
    d.stops--;
    const wantsHome = d.stops <= 0 || this.rng() > this.activity;
    if (wantsHome || !this.headTo(d, this.pickDestination(d))) this.sendHome(d, false);
    else {
      if (d.fade < 1) d.state = 'leaving';
      else d.state = 'walking';
    }
  }

  private sendHome(d: Dreamer, instant: boolean): void {
    this.release(d);
    d.afterWalk = 'arrive';
    if (instant || !this.headTo(d, d.home)) {
      d.state = 'home';
      d.fade = 0;
      d.timer = 10 + this.rng() * 40;
      return;
    }
    d.state = d.fade < 1 ? 'leaving' : 'walking';
  }

  private walk(d: Dreamer, dt: number): void {
    let step = d.speed * dt;
    while (step > 0 && d.routeIndex < d.route.length) {
      const p = d.route[d.routeIndex];
      const dx = p.x - d.x, dz = p.z - d.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= step) {
        d.x = p.x;
        d.z = p.z;
        step -= dist;
        d.routeIndex++;
        continue;
      }
      d.x += (dx / dist) * step;
      d.z += (dz / dist) * step;
      const want = Math.atan2(dx, dz);
      let diff = want - d.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      d.heading += diff * Math.min(1, dt * 8);
      step = 0;
    }
    if (d.routeIndex < d.route.length) return;

    if (d.afterWalk === 'sit') {
      // Reached the chair: sit down facing the table
      d.afterWalk = 'arrive';
      d.state = 'seated';
      d.timer = 10 + this.rng() * 10;
      return;
    }
    if (d.afterWalk === 'board' && d.trip && d.seat && !d.seat.gate) {
      d.afterWalk = 'arrive';
      if (d.trip.line.docked() === d.trip.from) {
        d.state = 'seated';
        d.trip.boardedAt = d.trip.line.arrivals();
        return;
      }
      // Missed it: back onto the platform for the next one
      this.release(d);
      d.route = [{ x: d.trip.board.x, z: d.trip.board.z }];
      d.routeIndex = 0;
      return;
    }
    if (d.afterWalk === 'board') {
      d.afterWalk = 'arrive';
      const seat = d.seat;
      if (seat?.gate?.docked()) {
        d.state = 'seated';
        d.lap = seat.gate.lap();
        return;
      }
      // Missed the train: back to the head of the line
      const t = d.target as Destination;
      this.release(d);
      const line = this.queues.get(t.id) ?? [];
      line.unshift(d);
      this.queues.set(t.id, line);
      d.state = 'queued';
      d.timer = 100;
      return;
    }
    if (d.afterWalk === 'stand') {
      d.afterWalk = 'arrive';
      this.nextStop(d);
      return;
    }
    const t = d.target!;
    d.heading = Math.atan2(t.faceX - d.x, t.faceZ - d.z);
    if (t === d.home) d.state = 'entering';
    else this.arrive(d, t as Destination);
  }

  /** At a destination: take a seat, queue for a ride, step inside or just look. */
  private arrive(d: Dreamer, t: Destination): void {
    if (d.trip && t === d.trip.board) {
      d.state = 'platform';
      d.timer = 150;
      return;
    }
    if (t.kind === 'stand' && this.stationPaths.stations.has(t.node)) {
      d.state = 'visiting';
      d.timer = 4 + this.rng() * 6;
      return;
    }
    const seats = this.seatsById.get(t.id) ?? [];
    const free = seats.filter(s => !this.taken.has(s) && this.canBoard(s));
    const pickFree = () => free[Math.floor(this.rng() * free.length)];
    if (t.kind === 'shop') {
      if (free.length && this.rng() < 0.65) this.takeSeat(d, pickFree());
      else d.state = 'entering';
      return;
    }
    if (!d.sleepwalker && this.slides.has(t.id)) {
      // Water slide: one after the other, a couple of seconds apart
      const line = this.queues.get(t.id) ?? [];
      if (!line.length && this.slideReady(t.id)) {
        this.startSlide(d, t.id);
        return;
      }
      line.push(d);
      this.queues.set(t.id, line);
      d.state = 'queued';
      d.timer = 40;
      return;
    }
    if (!d.sleepwalker && free.length && !(this.queues.get(t.id)?.length)) {
      this.takeSeat(d, pickFree());
      return;
    }
    if (!d.sleepwalker && seats.some(s => s.pose !== 'sit')) {
      const line = this.queues.get(t.id) ?? [];
      line.push(d);
      this.queues.set(t.id, line);
      d.state = 'queued';
      // A train may be out on its lap: wait longer for it to come back
      d.timer = seats.some(s => s.gate) ? 100 : 30;
      return;
    }
    d.state = 'visiting';
    d.timer = d.sleepwalker ? 10 + this.rng() * 10 : 4 + this.rng() * 6;
  }

  private takeSeat(d: Dreamer, seat: SeatAnchor): void {
    this.taken.set(seat, d);
    d.seat = seat;
    if (seat.gate) {
      // Station ride: walk along the platform to the waiting car
      const p = this.seatWorld(seat);
      d.route = [{ x: p.x, z: p.z }];
      d.routeIndex = 0;
      d.afterWalk = 'board';
      d.state = 'walking';
      d.fade = 1;
    } else if (seat.pose === 'sit') {
      const p = this.seatWorld(seat);
      d.route = [{ x: p.x, z: p.z }];
      d.routeIndex = 0;
      d.afterWalk = 'sit';
      d.state = 'walking';
    } else {
      d.state = 'boarding';
    }
  }

  private leaveSeat(d: Dreamer): void {
    const t = d.target!;
    if (d.seat?.gate) {
      // Climb out onto the platform and walk back to the path
      const p = this.seatWorld(d.seat);
      this.release(d);
      d.x = p.x;
      d.z = p.z;
      d.fade = 1;
      d.route = [{ x: t.x, z: t.z }];
      d.routeIndex = 0;
      d.afterWalk = 'stand';
      d.state = 'walking';
    } else if (d.seat?.pose === 'sit') {
      this.release(d);
      d.route = [{ x: t.x, z: t.z }];
      d.routeIndex = 0;
      d.afterWalk = 'stand';
      d.state = 'walking';
    } else {
      d.state = 'alighting';
    }
  }

  private slideReady(id: string): boolean {
    return this.clock - (this.lastLaunch.get(id) ?? -99) > 2.6;
  }

  private startSlide(d: Dreamer, id: string): void {
    this.lastLaunch.set(id, this.clock);
    d.slide = this.slides.get(id);
    d.slideDist = -1.6;
    d.state = 'sliding';
  }

  private slidePoint(ride: SlideRide, dist: number, out = this.seatPos): THREE.Vector3 {
    const { points, at } = ride;
    let i = 1;
    while (i < at.length - 1 && at[i] < dist) i++;
    const f = Math.min(1, Math.max(0, (dist - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1])));
    return out.copy(points[i - 1]).lerp(points[i], f);
  }

  /** Station rides only take riders while the train waits at the platform. */
  private canBoard(seat: SeatAnchor): boolean {
    return seat !== this.playerSeat && (!seat.gate || seat.gate.boarding());
  }

  /** Occupied by a Träumer or by the player. */
  isSeatTaken(seat: SeatAnchor): boolean {
    return this.taken.has(seat) || seat === this.playerSeat;
  }

  /** Third person: draws the watched Träumer although the camera follows its eyes. */
  showWatched(on: boolean): void {
    this.eyeShown = on;
  }

  /**
   * Places the player's own figure (feet position, Träumer heading), or hides it
   * with null. Walking adds the same soft gait the Träumer have.
   */
  placePlayer(feet: THREE.Vector3 | null, heading = 0, scale = 1, walkPhase = -1): void {
    const fig = this.player;
    fig.visible = feet !== null;
    if (!feet) return;
    const walking = walkPhase >= 0;
    fig.position.set(feet.x, feet.y + (walking ? Math.abs(Math.sin(walkPhase)) * 0.012 * scale : 0), feet.z);
    fig.rotation.set(0, heading, walking ? Math.sin(walkPhase) * 0.07 : 0);
    fig.scale.setScalar(scale);
  }

  /** Keeps Träumer out of the seat the player rides in; not saved anywhere. */
  reserveSeat(seat: SeatAnchor | null): void {
    this.playerSeat = seat;
  }

  /** Seats per building id, as the builders reported them. */
  seatsOf(buildingId: string): readonly SeatAnchor[] {
    return this.seatsById.get(buildingId) ?? [];
  }

  /** Frees the seat and the place in a queue. */
  private release(d: Dreamer): void {
    if (d.seat && this.taken.get(d.seat) === d) this.taken.delete(d.seat);
    d.seat = null;
    for (const line of this.queues.values()) {
      const i = line.indexOf(d);
      if (i >= 0) line.splice(i, 1);
    }
  }

  private seatWorld(seat: SeatAnchor): THREE.Vector3 {
    return seat.object.localToWorld(this.seatPos.copy(seat.local));
  }

  private nodeAt(x: number, z: number): number {
    const gx = Math.floor(x + GRID_SIZE / 2), gz = Math.floor(z + GRID_SIZE / 2);
    return isInsideGrid(gx, gz) ? cellIndex(gx, gz) : -1;
  }

  /** Breadth-first search over path tiles; terraces only meet at stairs. */
  private findPath(from: number, to: number, avoid = -1): number[] | null {
    if (from < 0 || !this.walkable[from] || !this.walkable[to]) return null;
    if (from === to) return [from];
    const prev = new Int32Array(GRID_SIZE * GRID_SIZE).fill(-1);
    if (avoid >= 0) prev[avoid] = avoid;
    prev[from] = from;
    const queue = [from];
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const gx = i % GRID_SIZE, gz = Math.floor(i / GRID_SIZE);
      for (let side = 0; side < 4; side++) {
        const [dx, dz] = SIDES[side];
        const x = gx + dx, z = gz + dz;
        if (!isInsideGrid(x, z)) continue;
        const j = cellIndex(x, z);
        if (!this.walkable[j] || prev[j] >= 0 || !(this.stationPaths.edges[i] & (1 << side))) continue;
        prev[j] = i;
        if (j === to) {
          const path = [j];
          for (let k = i; k !== from; k = prev[k]) path.push(k);
          path.push(from);
          return path.reverse();
        }
        queue.push(j);
      }
    }
    return null;
  }

  /** Shared with the walk camera so paths, stairs and station openings agree. */
  isWalkableCell(index: number): boolean {
    return this.walkable[index] === 1;
  }

  hasPathEdge(from: number, to: number): boolean {
    const side = to === from - GRID_SIZE ? 0 : to === from + 1 ? 1 : to === from + GRID_SIZE ? 2 : 3;
    return (this.stationPaths.edges[from] & (1 << side)) !== 0;
  }

  /** Height of the walking surface: paving, stair flights and bridge arches. */
  heightAt(x: number, z: number): number {
    const i = this.nodeAt(x, z);
    if (i < 0 || !this.walkable[i]) return terraceTopY(i >= 0 ? this.levels[i] ?? 0 : 0) + PAVING_HEIGHT;
    const gx = i % GRID_SIZE, gz = Math.floor(i / GRID_SIZE);
    const c = gridToWorldCenter(gx, gz);
    const ox = x - c.x, oz = z - c.z;
    const bridge = this.bridges.get(i);
    if (bridge) {
      const off = bridge.axis === 'x' ? ox : oz;
      const t = 0.5 + off / 1.2;
      return bridge.base + 0.25 + 4 * t * (1 - t) * 0.22 + 0.01;
    }
    let y = this.nodeHeight[i];
    const stairs = this.stairs.get(i) ?? 0;
    SIDES.forEach(([dx, dz], side) => {
      if (!(stairs & (1 << side))) return;
      const along = dx * ox + dz * oz;
      if (along > 0) y += TERRACE_STEP * Math.min(1, along / 0.5);
    });
    return y;
  }

  // -------------------------------------------------------------------------
  // Selection: info card, marker, camera follow
  // -------------------------------------------------------------------------

  /** The visible Träumer nearest to the pointer, within a forgiving radius. */
  pick(ndc: THREE.Vector2, camera: THREE.Camera, width: number, height: number): boolean {
    const best = this.nearest(ndc, camera, width, height);
    if (best) this.select(best);
    return best !== null;
  }

  /** Marks the Träumer under the pointer; returns its name and position for the tooltip. */
  hover(ndc: THREE.Vector2 | null, camera: THREE.Camera, width: number, height: number):
    { name: string; activity: string; position: THREE.Vector3 } | null {
    const d = ndc ? this.nearest(ndc, camera, width, height) : null;
    this.hovered = d;
    if (!d) return null;
    return { name: d.name, activity: this.describe(d), position: new THREE.Vector3(d.px, d.py, d.pz) };
  }

  private nearest(ndc: THREE.Vector2, camera: THREE.Camera, width: number, height: number): Dreamer | null {
    let best: Dreamer | null = null;
    let bestDist = 22; // pixels
    for (const d of this.dreamers) {
      if (d.state === 'home' || d.fade <= 0.3) continue;
      const p = this.pickPoint.set(d.px, d.py + 0.1, d.pz).project(camera);
      const dx = (p.x - ndc.x) * width / 2, dy = (p.y - ndc.y) * height / 2;
      const dist = Math.hypot(dx, dy);
      if (dist < bestDist) {
        bestDist = dist;
        best = d;
      }
    }
    return best;
  }

  select(d: Dreamer | null): void {
    this.selected = d;
    if (!d) this.following = false;
  }

  hasSelection(): boolean {
    return this.selected !== null;
  }

  hasHover(): boolean {
    return this.hovered !== null;
  }

  setFollow(on: boolean): void {
    this.following = on && this.selected !== null;
  }

  /** Where the camera should drift to while following, or null. */
  followTarget(out: THREE.Vector3): THREE.Vector3 | null {
    return this.following ? this.selectedPosition(out) : null;
  }

  selectedPosition(out: THREE.Vector3): THREE.Vector3 | null {
    const d = this.selected;
    if (!d || d.state === 'home') return null;
    return out.set(d.px, d.py, d.pz);
  }

  /** Looks through the selected Träumer's eyes from the next frame on. */
  watchSelected(): boolean {
    const d = this.selected;
    if (!d || this.eyeGone(d)) return false;
    this.eye = d;
    this.eyeView.gone = true; // until draw() has placed the eye
    return true;
  }

  /** Stops looking through its eyes; may select it again for the info card. */
  stopWatching(reselect: boolean): void {
    const d = this.eye;
    this.eye = null;
    if (reselect && d && this.dreamers.includes(d) && !this.eyeGone(d)) this.select(d);
  }

  /** The current eye pose, or null when nobody is watched. Valid after update(). */
  getEyeView(): EyeView | null {
    return this.eye ? this.eyeView : null;
  }

  /** Name and activity of the watched Träumer, for the walk overlay. */
  getWatchedInfo(): { name: string; activity: string } | null {
    const d = this.eye;
    return d ? { name: d.name, activity: this.describe(d) } : null;
  }

  /** Inside a building, at home, or shrinking into a doorway. */
  private eyeGone(d: Dreamer): boolean {
    if (d.state === 'home') return true;
    if (d.state === 'entering' || d.state === 'visiting' || d.state === 'leaving') return d.fade < 0.55;
    return d.fade <= 0.02;
  }

  getSelectedInfo(): DreamerInfo | null {
    const d = this.selected;
    if (!d) return null;
    return {
      name: d.name,
      activity: this.describe(d),
      home: d.home.label,
      mood: d.sleepwalker ? 'schlafwandelnd' : this.night > 0.6 ? 'schläfrig'
        : d.state === 'seated' ? 'zufrieden' : d.state === 'queued' ? 'geduldig' : 'verträumt',
      atHome: d.state === 'home',
      following: this.following
    };
  }

  private describe(d: Dreamer): string {
    const t = d.target as Destination | Home | null;
    const goingHome = t === d.home;
    const place = t && !goingHome ? (t as Destination).label : '';
    const pose = d.seat?.pose;
    const trip = d.trip;
    const bound = trip ? (trip.final === d.home ? 'nach Hause' : `zu: ${(trip.final as Destination).label}`) : '';
    if (trip && d.state === 'platform') return `wartet am Bahnhof auf den Zug, ${bound}`;
    if (trip && d.state === 'seated') return `fährt mit der Bahn ${bound}`;
    if (trip && d.state === 'walking') return d.afterWalk === 'board' ? 'steigt in den Zug' : `geht zum Bahnhof, dann mit der Bahn ${bound}`;
    switch (d.state) {
      case 'platform': return 'wartet am Bahnhof';
      case 'home': return 'ist zu Hause';
      case 'leaving': return goingHome ? 'macht sich auf den Heimweg' : 'tritt hinaus';
      case 'entering': return goingHome ? 'geht hinein' : `betritt: ${place}`;
      case 'boarding': return `steigt ein: ${place}`;
      case 'alighting': return `steigt aus: ${place}`;
      case 'sliding': return (d.slideDist ?? 0) < 0 ? `steigt auf den Turm: ${place}` : `rutscht: ${place}`;
      case 'queued': {
        const line = this.queues.get((t as Destination).id) ?? [];
        return `wartet an: ${place} (Platz ${line.indexOf(d) + 1} in der Schlange)`;
      }
      case 'seated':
        return pose === 'sit' ? `sitzt bei: ${place}` : `fährt mit: ${place}`;
      case 'visiting':
        if (d.fade <= 0) return `drinnen: ${place}`;
        if ((t as Destination).kind === 'stand') return `steht am Tresen: ${place}`;
        return d.sleepwalker ? `steht still bei: ${place}` : `verweilt bei: ${place}`;
      case 'walking':
        if (d.afterWalk === 'sit') return `sucht sich einen Platz: ${place}`;
        if (d.afterWalk === 'stand') return `steht auf: ${place}`;
        if (goingHome) return d.sleepwalker ? 'schlafwandelt heimwärts' : 'auf dem Heimweg';
        return d.sleepwalker ? `schlafwandelt zu: ${place}` : `unterwegs zu: ${place}`;
    }
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  private draw(elapsed: number): void {
    let n = 0;
    for (const d of this.dreamers) {
      if (d.state === 'home' || d.fade <= 0.02 || n >= MAX_FIGURES) continue;
      const walking = d.state === 'walking';
      const visiting = d.state === 'visiting';
      const t = elapsed * 9 * (d.speed / WALK_SPEED) + d.phase;
      const bob = walking ? Math.abs(Math.sin(t)) * 0.012 : 0;
      const sway = walking ? Math.sin(t) * 0.07 : visiting ? Math.sin(elapsed * 1.3 + d.phase) * 0.04 : 0;
      // Sleepwalkers float a hand's breadth above the ground
      const lift = d.sleepwalker ? 0.05 + Math.sin(elapsed * 1.4 + d.phase) * 0.015 : 0;
      // Fading in and out of a doorway: the figure grows from / shrinks into it
      const s = FIGURE_SCALE * (0.2 + 0.8 * smooth(0, 1, d.fade));

      const seated = d.state === 'seated' || d.state === 'alighting';
      if (d.state === 'sliding' && d.slide) {
        // Down the chute feet first, sitting low
        const dist = Math.max(0, d.slideDist ?? 0);
        const p = this.slidePoint(d.slide, dist, this.dummy.position);
        const ahead = this.slidePoint(d.slide, Math.min(d.slide.length, dist + 0.05), this.slideAhead);
        p.y += 0.01;
        this.dummy.rotation.set(0, Math.atan2(ahead.x - p.x, ahead.z - p.z), 0);
        this.dummy.scale.set(s, s * 0.7, s);
      } else if (seated && d.seat) {
        // On a chair, bench or moving ride seat: follow it, a little lower and shorter
        // Ride animations move the seat just before this: bring its matrix up to date first
        d.seat.object.updateWorldMatrix(true, false);
        const p = this.seatWorld(d.seat);
        const dir = this.seatDir.copy(d.seat.face).transformDirection(d.seat.object.matrixWorld);
        const pod = d.seat.pose === 'pod';
        const ride = d.seat.pose === 'ride';
        if (d.seat.gate) {
          // Coaster car: lean, climb and turn over with it
          this.dummy.position.copy(p);
          d.seat.object.getWorldQuaternion(this.dummy.quaternion);
        } else {
          this.dummy.position.set(p.x, p.y - (pod ? 0 : 0.03), p.z);
          this.dummy.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
        }
        // Riders are drawn larger than walkers so they read from the usual camera distance
        if (ride) this.dummy.scale.set(s * RIDER_SCALE, s * RIDER_SCALE * 0.88, s * RIDER_SCALE);
        else this.dummy.scale.set(s * (pod ? 0.8 : 1), s * 0.8, s * (pod ? 0.8 : 1));
      } else {
        this.dummy.position.set(d.x, this.heightAt(d.x, d.z) + bob + lift, d.z);
        this.dummy.rotation.set(0, d.heading, sway);
        this.dummy.scale.setScalar(s);
      }
      this.dummy.updateMatrix();
      d.px = this.dummy.position.x;
      d.py = this.dummy.position.y;
      d.pz = this.dummy.position.z;
      if (d === this.eye) {
        // Looking out of these eyes: place the camera, and draw no body or head around it
        // unless the camera looks on from behind
        const view = this.eyeView;
        const e = this.dummy.matrix.elements;
        if (seated && d.seat) {
          // Any ride: the same orientation rules as the player's own ride camera
          seatView(d.seat, seatKind(d.seat), view);
        } else {
          view.heading = Math.atan2(e[8], e[10]);
          view.pitch = view.roll = 0;
        }
        view.grounded = !seated && d.state !== 'sliding';
        view.moving = d.state === 'walking';
        if (view.grounded) {
          // Leave out the walking bob: steady eyes, no head-bobbing
          view.position.set(d.x, this.dummy.position.y - bob + DreamerSystem.EYE_LOCAL.y * s, d.z);
        } else {
          view.position.copy(DreamerSystem.EYE_LOCAL).applyMatrix4(this.dummy.matrix);
        }
        if (!this.eyeShown) continue;
      }
      this.bodies.setMatrixAt(n, this.dummy.matrix);
      this.tmpColor.copy(d.color);
      if (d.sleepwalker) this.tmpColor.lerp(new THREE.Color(0xd8d0ff), 0.6);
      this.bodies.setColorAt(n, this.tmpColor);
      this.headDummy.position.set(0, 0.17, 0);
      this.headDummy.rotation.set(0, 0, 0);
      this.headDummy.scale.setScalar(1);
      this.headDummy.updateMatrix();
      this.headDummy.matrix.premultiply(this.dummy.matrix);
      this.heads.setMatrixAt(n, this.headDummy.matrix);
      n++;
    }
    for (const mesh of [this.bodies, this.heads]) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = n > 0;
    }
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
    if (this.eye) this.eyeView.gone = this.eyeGone(this.eye);
    const sel = this.selected;
    this.marker.visible = Boolean(sel && sel.state !== 'home' && sel.fade > 0.02);
    if (sel && this.marker.visible) {
      this.marker.position.set(sel.px, sel.py + 0.012, sel.pz);
      this.marker.scale.setScalar(1 + Math.sin(elapsed * 3) * 0.12);
    }
    const hov = this.hovered;
    this.hoverMarker.visible = Boolean(hov && hov !== sel && hov.state !== 'home' && hov.fade > 0.02);
    if (hov && this.hoverMarker.visible) this.hoverMarker.position.set(hov.px, hov.py + 0.012, hov.pz);
  }

  dispose(): void {
    ((this.player.children[0] as THREE.Mesh).material as THREE.Material).dispose();
    this.bodies.geometry.dispose();
    this.heads.geometry.dispose();
    (this.bodies.material as THREE.Material).dispose();
    this.headMaterial.dispose();
  }
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

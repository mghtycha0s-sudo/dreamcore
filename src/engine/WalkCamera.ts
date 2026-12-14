import * as THREE from 'three';
import {
  GRID_SIZE, HALF_GRID, TERRACE_STEP, cellIndex, isInsideGrid, isParkGateType,
  type WorldStateManager
} from '../state/worldState';
import type { DreamerSystem, EyeView } from './Dreamers';
import { getBuildingDefinition, getEffectiveFootprint } from './buildingRegistry';

/** Open structures the player can walk into: their models, by building id. */
export type OpenStructureMeshes = (buildingId: string) => THREE.Object3D | undefined;

/** Floor heights scanned from an open structure's model, RES samples per tile. */
interface OpenFloor {
  root: THREE.Object3D;
  x0: number;
  z0: number;
  cols: number;
  rows: number;
  height: Float32Array;
}

const OPEN_RES = 8;
/** Scan floors from here above the terrain: anything higher is roof, not floor. */
const OPEN_SCAN_FROM = 0.42;
/** Highest step the player climbs without jumping inside open structures. */
const OPEN_STEP = 0.12;
/** Deepest step down there: never into a basin one could not jump out of again. */
const OPEN_DROP = 0.25;
/** Knee and chest height above the feet for the wall check. */
const OPEN_PROBES = [0.07, 0.17];

export const EYE_HEIGHT = 0.235;
/** Third person: the camera hangs this far behind and a little above the head. */
const BOOM_LENGTH = 0.78;
const BOOM_LIFT = 0.1;
const RADIUS = 0.09;
const DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
/** Resting downward tilt of the eyes. */
const EYE_PITCH = 0.06;
const TAU = Math.PI * 2;
/** Jump: about 0.14 high in ~0.67 s, a touch floatier on the way up. */
const JUMP_HEIGHT = 0.14;
const GRAVITY_RISE = 2.2;
const GRAVITY_FALL = 2.8;
const JUMP_V0 = Math.sqrt(2 * GRAVITY_RISE * JUMP_HEIGHT);
/** A press shortly before it can act still counts. */
const JUMP_BUFFER = 0.1;
/** Soft landing: a tiny dip that settles back in about 0.2 s. */
const LAND_DIP = 0.012;
const LAND_DIP_MIN_SPEED = 0.15;
const LAND_DIP_RATE = 14;

function wrapAngle(a: number): number {
  return a - TAU * Math.round(a / TAU);
}

/** A separate camera keeps the player's exact diorama framing intact. */
export class WalkCamera {
  readonly camera = new THREE.PerspectiveCamera(64, 1, 0.012, 96);
  readonly stick = new THREE.Vector2();
  /** The player's eye point; the camera sits here, or behind it in third person. */
  readonly head = new THREE.Vector3();
  /** Walked this frame, for the third-person figure's gait. */
  moving = false;
  private thirdPerson = false;
  private boom = 0;
  /** Last pose stood on the ground: the boom keeps out of buildings and terrain. */
  private grounded = true;
  private readonly boomDir = new THREE.Vector3();
  private readonly cells: ReturnType<WorldStateManager['buildOccupancySet']>;
  private readonly data: ReturnType<WorldStateManager['getData']>;
  /** Through a Träumer's eyes: the pose source, or null while walking freely. */
  private eyes: (() => EyeView | null) | null = null;
  private eyesFresh = false;
  /** Smoothed facing of the watched Träumer, and the player's look on top of it. */
  private baseYaw = 0;
  private yawOffset = 0;
  private pitch = EYE_PITCH;
  private sinceLook = 0;
  /** A ride's pitch and bank as the camera follows them, damped for comfort. */
  private tiltPitch = 0;
  private tiltRoll = 0;
  /** Short glide to a standing place after letting go of a Träumer. */
  private readonly glideFrom = new THREE.Vector3();
  private readonly glideTo = new THREE.Vector3();
  private glide = 1;
  private glideYawFrom = 0;
  private glideYawTo = 0;
  /** Blend from where the player stood into a ride seat. */
  private readonly blendFrom = new THREE.Vector3();
  private blend = 1;
  /** Jump state: airborne flag, vertical speed, buffered press time left, landing dip. */
  private airborne = false;
  private jumpV = 0;
  private jumpBuffer = 0;
  private dip = 0;
  /** Open structures by building id, with their scanned floors. */
  private readonly open = new Map<string, OpenFloor>();
  private readonly ray = new THREE.Raycaster();
  private readonly hits: THREE.Intersection[] = [];
  private readonly rayFrom = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();

  constructor(
    world: WorldStateManager,
    private readonly paths: DreamerSystem,
    private readonly ground: (x: number, z: number) => number,
    openMeshes?: OpenStructureMeshes
  ) {
    this.cells = world.buildOccupancySet();
    this.data = world.getData();
    this.camera.rotation.order = 'YXZ';
    this.ray.params.Line = { threshold: 0 };
    this.ray.params.Points = { threshold: 0 };
    if (openMeshes) {
      for (const b of this.data.buildings) {
        const def = getBuildingDefinition(b.type);
        const root = def?.walkInside ? openMeshes(b.id) : undefined;
        if (def && root) this.scanOpenFloor(b.id, root, b.gridX, b.gridZ, getEffectiveFootprint(def, b.rotation));
      }
    }
  }

  /**
   * Casts rays down from just above head height over the structure's footprint:
   * the first solid surface below is the floor there (roofs stay above the rays).
   * Walls are not found this way; moveTo() feels for them while walking.
   */
  private scanOpenFloor(id: string, root: THREE.Object3D, gx: number, gz: number, fp: { w: number; d: number }): void {
    root.updateWorldMatrix(true, true);
    const cols = fp.w * OPEN_RES, rows = fp.d * OPEN_RES;
    const floor: OpenFloor = {
      root, x0: gx - HALF_GRID, z0: gz - HALF_GRID, cols, rows, height: new Float32Array(cols * rows)
    };
    this.rayDir.set(0, -1, 0);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = floor.x0 + (c + 0.5) / OPEN_RES, z = floor.z0 + (r + 0.5) / OPEN_RES;
        const terrain = this.ground(x, z);
        this.rayFrom.set(x, terrain + OPEN_SCAN_FROM, z);
        this.ray.set(this.rayFrom, this.rayDir);
        this.ray.far = OPEN_SCAN_FROM + 0.2;
        const hit = this.firstSolid(root, true);
        floor.height[r * cols + c] = hit ? Math.max(terrain, hit.point.y) : terrain;
      }
    }
    this.open.set(id, floor);
  }

  /** First hit on something solid; floors skip see-through surfaces such as water. */
  private firstSolid(root: THREE.Object3D, floorOnly: boolean): THREE.Intersection | null {
    this.hits.length = 0;
    this.ray.intersectObject(root, true, this.hits);
    for (const hit of this.hits) {
      const m = (hit.object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      const mat = Array.isArray(m) ? m[0] : m;
      if (!mat || !mat.visible) continue;
      if (floorOnly && mat.transparent && mat.opacity < 0.6) continue;
      return hit;
    }
    return null;
  }

  private openAt(i: number): OpenFloor | undefined {
    const b = i < 0 ? undefined : this.cells.get(i);
    return b ? this.open.get(b.id) : undefined;
  }

  /** Something in the way between here and there, at knee or chest height. */
  private openBlocked(root: THREE.Object3D, fromX: number, fromZ: number, x: number, z: number, feet: number): boolean {
    const dx = x - fromX, dz = z - fromZ;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return false;
    this.rayDir.set(dx / len, 0, dz / len);
    this.ray.far = len + RADIUS;
    for (const h of OPEN_PROBES) {
      this.rayFrom.set(fromX, feet + h, fromZ);
      this.ray.set(this.rayFrom, this.rayDir);
      if (this.firstSolid(root, false)) return true;
    }
    return false;
  }

  private index(x: number, z: number): number {
    const gx = Math.floor(x + HALF_GRID), gz = Math.floor(z + HALF_GRID);
    return isInsideGrid(gx, gz) ? cellIndex(gx, gz) : -1;
  }

  /** NaN marks a solid footprint, water, or the edge of the playable island. */
  private floor(x: number, z: number): number {
    const i = this.index(x, z);
    if (i < 0) return NaN;
    const b = this.cells.get(i);
    if (!b) {
      if (this.data.waterMask[i]) return NaN;
      const y = this.ground(x, z);
      return y > 0.025 ? y : NaN;
    }
    if (!this.paths.isWalkableCell(i)) {
      const open = this.open.get(b.id);
      if (!open) return NaN;
      const c = Math.min(open.cols - 1, Math.max(0, Math.floor((x - open.x0) * OPEN_RES)));
      const r = Math.min(open.rows - 1, Math.max(0, Math.floor((z - open.z0) * OPEN_RES)));
      return open.height[r * open.cols + c];
    }
    // Keep inside the rails or doorposts, even where a tile borders open grass.
    const bridge = b.type === 'dream_bridge', pier = b.type === 'wooden_pier';
    if (bridge || pier || isParkGateType(b.type)) {
      const across = b.rotation % 2 ? z : x;
      const halfWidth = bridge ? 0.255 : pier ? 0.205 : 0.35;
      if (Math.abs(across - Math.floor(across) - 0.5) > halfWidth) return NaN;
      if (pier) return this.data.levelMask[i] * TERRACE_STEP + 0.215;
    }
    return this.paths.heightAt(x, z);
  }

  private canStand(x: number, z: number): boolean {
    const y = this.floor(x, z);
    if (!Number.isFinite(y)) return false;
    for (const [dx, dz] of DIRECTIONS) {
      const edge = this.floor(x + dx * RADIUS, z + dz * RADIUS);
      if (!Number.isFinite(edge) || Math.abs(edge - y) > 0.18) return false;
    }
    return true;
  }

  private resetJump(): void {
    this.airborne = false;
    this.jumpV = 0;
    this.jumpBuffer = 0;
    this.dip = 0;
  }

  /** Asks for a jump; update() performs it once the free walk is grounded. */
  jump(): void {
    this.jumpBuffer = JUMP_BUFFER;
  }

  /** Prefer a nearby path. Also allow empty maps with only open meadow. */
  place(origin: THREE.Vector3, heading: THREE.Vector3): boolean {
    this.resetJump();
    const p = this.head;
    let best = Infinity;
    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
      const x = i % GRID_SIZE - HALF_GRID + 0.5;
      const z = Math.floor(i / GRID_SIZE) - HALF_GRID + 0.5;
      const score = (x - origin.x) ** 2 + (z - origin.z) ** 2 + (this.paths.isWalkableCell(i) ? 0 : 5);
      if (score >= best || !this.canStand(x, z)) continue;
      best = score;
      p.set(x, this.floor(x, z) + EYE_HEIGHT, z);
    }
    if (!Number.isFinite(best)) return false;

    // Look down the street instead of starting nose-to-wall.
    let yaw = Math.atan2(-heading.x, -heading.z);
    if (this.paths.isWalkableCell(this.index(p.x, p.z))) {
      let longest = -Infinity;
      for (const [dx, dz] of DIRECTIONS) {
        let score = (dx * heading.x + dz * heading.z) * 0.4;
        let from = this.index(p.x, p.z);
        for (let i = 1; i <= 6; i++) {
          const to = this.index(p.x + dx * i, p.z + dz * i);
          if (to < 0 || !this.paths.hasPathEdge(from, to)) break;
          score++;
          from = to;
        }
        if (score > longest) {
          longest = score;
          yaw = Math.atan2(-dx, -dz);
        }
      }
    }
    this.camera.rotation.set(0.075, yaw, 0);
    this.syncView(0);
    return true;
  }

  get watching(): boolean {
    return this.eyes !== null;
  }

  /**
   * Rides along behind a Träumer's eyes or in a ride seat; followEyes() moves the
   * camera each frame. With blend the camera eases over from where it stands and
   * keeps the current view, instead of cutting.
   */
  attachEyes(source: () => EyeView | null, blend = false): void {
    this.eyes = source;
    this.tiltPitch = this.tiltRoll = 0;
    this.yawOffset = 0;
    this.sinceLook = 0;
    this.resetJump();
    this.glide = 1;
    if (blend) {
      this.eyesFresh = false;
      this.blend = 0;
      this.blendFrom.copy(this.head);
      this.baseYaw = this.camera.rotation.y;
      this.pitch = this.camera.rotation.x;
    } else {
      this.eyesFresh = true;
      this.blend = 1;
      this.pitch = EYE_PITCH;
    }
  }

  /** Steps off a ride: glides down to a standing place and walks freely from there. */
  leaveTo(spot: THREE.Vector3): void {
    this.eyes = null;
    this.blend = 1;
    this.resetJump();
    const p = this.head;
    this.glideFrom.copy(p);
    this.glideTo.set(spot.x, this.floor(spot.x, spot.z) + EYE_HEIGHT, spot.z);
    if (!Number.isFinite(this.glideTo.y)) this.glideTo.y = spot.y;
    this.glideYawFrom = this.glideYawTo = this.camera.rotation.y;
    this.glide = 0;
  }

  /**
   * Follows the watched Träumer after the simulation has drawn it this frame.
   * Returns false once it has gone indoors or home.
   */
  followEyes(dt: number): boolean {
    const view = this.eyes?.();
    if (!view || view.gone) return false;
    this.followView(view, dt);
    this.grounded = view.grounded;
    this.syncView(dt);
    return true;
  }

  private followView(view: EyeView, dt: number): void {
    const p = this.head;
    const target = view.heading + Math.PI;
    if (this.blend < 1) {
      // Boarding: ease from the platform into the moving seat
      this.blend = Math.min(1, this.blend + dt * 1.1);
      const t = this.blend * this.blend * (3 - 2 * this.blend);
      p.lerpVectors(this.blendFrom, view.position, t);
      this.baseYaw += wrapAngle(target - this.baseYaw) * (1 - Math.exp(-3 * dt));
    } else if (this.eyesFresh || p.distanceToSquared(view.position) > 0.36) {
      // First frame, or the Träumer was set somewhere else (alighting a train): cut
      p.copy(view.position);
      this.baseYaw = target;
      this.eyesFresh = false;
    } else {
      p.x = view.position.x;
      p.z = view.position.z;
      // Smooth stair steps on foot; on a seat the eye rides exactly with it
      p.y = view.grounded ? THREE.MathUtils.damp(p.y, view.position.y, 14, dt) : view.position.y;
      this.baseYaw += wrapAngle(target - this.baseYaw) * (1 - Math.exp(-2.6 * dt));
    }
    this.sinceLook += dt;
    if (view.moving && this.sinceLook > 2.5) {
      // While walking, a wandering look slowly settles back on the way ahead
      this.yawOffset = THREE.MathUtils.damp(this.yawOffset, 0, 0.7, dt);
      this.pitch = THREE.MathUtils.damp(this.pitch, EYE_PITCH, 0.7, dt);
    }
    // Ride tilt eases in and out; level cabins and the ground pass zero
    this.tiltPitch = THREE.MathUtils.damp(this.tiltPitch, view.pitch, 4, dt);
    this.tiltRoll = THREE.MathUtils.damp(this.tiltRoll, view.roll, 4, dt);
    this.camera.rotation.set(
      THREE.MathUtils.clamp(this.pitch + this.tiltPitch, -1.45, 1.45), this.baseYaw + this.yawOffset, this.tiltRoll);
  }

  /**
   * Lets go of the Träumer and walks on freely from here, keeping the view.
   * Glides to the nearest standing place when the eyes were somewhere unwalkable.
   */
  releaseEyes(turnAround = false): boolean {
    this.eyes = null;
    this.resetJump();
    const p = this.head;
    const yaw = this.camera.rotation.y, pitch = this.camera.rotation.x;
    this.glideFrom.copy(p);
    this.glideYawFrom = this.glideYawTo = yaw;
    if (turnAround) {
      // It went in through a door: step back from it and face the street again
      this.glideYawTo = yaw + Math.PI;
      const bx = p.x + Math.sin(yaw) * 0.3, bz = p.z + Math.cos(yaw) * 0.3;
      if (this.canStand(bx, bz)) p.set(bx, this.floor(bx, bz) + EYE_HEIGHT, bz);
    }
    if (!this.canStand(p.x, p.z)) {
      const heading = this.glideTo.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      if (!this.place(p, heading)) {
        p.copy(this.glideFrom);
        return false;
      }
    }
    if (!turnAround && p.distanceToSquared(this.glideFrom) < 1e-6) {
      this.camera.rotation.set(pitch, yaw, 0);
      return true;
    }
    this.glideTo.copy(p);
    p.copy(this.glideFrom);
    this.camera.rotation.set(pitch, yaw, 0);
    this.glide = 0;
    return true;
  }

  look(yaw: number, pitch: number): void {
    if (this.eyes) {
      this.yawOffset = wrapAngle(this.yawOffset - yaw);
      this.pitch = THREE.MathUtils.clamp(this.pitch - pitch, -1.35, 1.35);
      this.sinceLook = 0;
      return;
    }
    const rotation = this.camera.rotation;
    rotation.y -= yaw;
    rotation.x = THREE.MathUtils.clamp(rotation.x - pitch, -1.35, 1.35);
  }

  private moveTo(x: number, z: number): void {
    const p = this.head;
    const from = this.index(p.x, p.z), to = this.index(x, z);
    if (to < 0) return;
    if (from !== to) {
      const paved = this.paths.isWalkableCell(from) && this.paths.isWalkableCell(to);
      if (paved ? !this.paths.hasPathEdge(from, to) : this.data.levelMask[from] !== this.data.levelMask[to]) return;
    }
    if (!this.canStand(x, z)) return;
    // Inside open structures: climb low steps only, and bump into walls, pillars and swings
    const openFrom = this.openAt(from), openTo = this.openAt(to);
    if (openFrom || openTo) {
      const feet = p.y - EYE_HEIGHT + this.dip;
      const next = this.floor(x, z);
      if (next > feet + OPEN_STEP || next < feet - OPEN_DROP) return;
      if (openTo && this.openBlocked(openTo.root, p.x, p.z, x, z, feet)) return;
      if (openFrom && openFrom !== openTo && this.openBlocked(openFrom.root, p.x, p.z, x, z, feet)) return;
    }
    p.x = x;
    p.z = z;
  }

  setThirdPerson(on: boolean): void {
    this.thirdPerson = on;
  }

  /** How far the camera hangs behind the head right now, 0 in first person. */
  get boomLength(): number {
    return this.boom;
  }

  update(dt: number, keys: ReadonlySet<string>): void {
    this.moving = false;
    this.step(dt, keys);
    if (!this.eyes) {
      this.grounded = true;
      this.syncView(dt);
    }
  }

  /**
   * Places the camera at the head, or behind it on a boom that keeps the view
   * direction. On the ground the boom shortens instead of entering walls.
   */
  private syncView(dt: number): void {
    const cam = this.camera.position;
    const want = this.thirdPerson ? BOOM_LENGTH : 0;
    const r = this.camera.rotation;
    const cp = Math.cos(r.x);
    const back = this.boomDir.set(Math.sin(r.y) * cp, -Math.sin(r.x), Math.cos(r.y) * cp);
    let reach = want;
    if (want > 0 && this.grounded) {
      for (let k = 1; k <= 8; k++) {
        const d = want * k / 8;
        const x = this.head.x + back.x * d, z = this.head.z + back.z * d;
        const y = this.head.y + BOOM_LIFT * k / 8 + back.y * d;
        const f = this.floor(x, z);
        if (!Number.isFinite(f) || y < f + 0.06) {
          reach = Math.max(0, want * (k - 1) / 8 - 0.04);
          break;
        }
      }
    }
    // Pull in at once to stay clear of walls, swing back out gently
    this.boom = reach < this.boom || dt <= 0 ? reach : THREE.MathUtils.damp(this.boom, reach, 5, dt);
    const lift = want > 0 ? BOOM_LIFT * this.boom / want : 0;
    cam.set(this.head.x + back.x * this.boom, this.head.y + lift + back.y * this.boom, this.head.z + back.z * this.boom);
  }

  private step(dt: number, keys: ReadonlySet<string>): void {
    const axis = (pos: string, neg: string) => Number(keys.has(pos)) - Number(keys.has(neg));
    const turn = axis('arrowright', 'arrowleft'), tilt = axis('arrowdown', 'arrowup');
    if (turn || tilt) this.look(turn * dt * 1.9, tilt * dt * 1.35);
    // Presses expire here, so one made while watching or riding never fires later
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.eyes) return;
    const p = this.head;
    if (this.glide < 1) {
      // Settle onto the ground beside the place the Träumer left from
      this.glide = Math.min(1, this.glide + dt * 0.9);
      const t = this.glide * this.glide * (3 - 2 * this.glide);
      p.lerpVectors(this.glideFrom, this.glideTo, t);
      this.camera.rotation.y = this.glideYawFrom + (this.glideYawTo - this.glideYawFrom) * t;
      return;
    }
    const forward = axis('w', 's') + this.stick.y, right = axis('d', 'a') + this.stick.x;
    if (forward || right) {
      this.moving = true;
      const distance = dt * (keys.has('shift') ? 1.85 : 1.05) / Math.max(1, Math.hypot(forward, right));
      const sin = Math.sin(this.camera.rotation.y), cos = Math.cos(this.camera.rotation.y);
      // Resolve the axes separately to slide along walls. Frame time is capped at 50 ms.
      this.moveTo(p.x + (right * cos - forward * sin) * distance, p.z);
      this.moveTo(p.x, p.z - (forward * cos + right * sin) * distance);
    }
    const ground = this.floor(p.x, p.z) + EYE_HEIGHT;
    if (!this.airborne && this.jumpBuffer > 0 && Number.isFinite(ground)) {
      this.airborne = true;
      this.jumpV = JUMP_V0;
      this.jumpBuffer = 0;
    }
    if (this.airborne && Number.isFinite(ground)) {
      this.jumpV -= (this.jumpV > 0 ? GRAVITY_RISE : GRAVITY_FALL) * dt;
      p.y += this.jumpV * dt;
      if (p.y <= ground) {
        // Landed, or a stair/bridge rose under us: never sink into the floor
        if (this.jumpV <= 0) {
          this.airborne = false;
          this.dip = this.jumpV < -LAND_DIP_MIN_SPEED ? LAND_DIP : 0;
          p.y = ground - this.dip;
        } else {
          p.y = ground;
        }
      }
      return;
    }
    this.airborne = false;
    this.dip = THREE.MathUtils.damp(this.dip, 0, LAND_DIP_RATE, dt);
    p.y = THREE.MathUtils.damp(p.y, ground - this.dip, 23, dt);
  }
}

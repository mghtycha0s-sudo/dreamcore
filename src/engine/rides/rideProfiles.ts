import * as THREE from 'three';
import type { SeatAnchor } from '../seats';
import type { EyeView } from '../Dreamers';

/**
 * How a ride carries its passengers, which decides how a camera rides along.
 * Both the player's ride camera (RideSession) and a watched Träumer's eyes use
 * seatView(), so a Träumer on any of these rides is followed the same way.
 *
 * - gondola: cabins that hang level (Ferris wheels). Position and heading only:
 *   the horizon stays level whatever the cabin swings.
 * - track: cars on rails (coasters, railway). Heading follows the car; its pitch
 *   and bank are passed on only in part (TRACK_COMFORT) and the walk camera
 *   damps them, so loops and steep drops stay easy on the eyes.
 * - rotor: seats on a turning rotor (carousel, swing ride, teacups). Position and
 *   the seat's heading; a swing chair's outward tilt is passed on in part.
 */
export type RideKind = 'gondola' | 'track' | 'rotor';

export interface RideProfile {
  kind: RideKind;
  /** Shown in the boarding prompt. */
  label: string;
  /** Eye height above the seat anchor, in the seat object's local units. */
  eyeLift: number;
  /** Gondola: board and leave only while the seat is this close above its lowest point. */
  boardingWindow: number;
}

/**
 * Rides the player can board, by building type. Planned order and kinds:
 *   1. park_ferris_wheel_large  gondola  (done)
 *   2. coaster station           track    seats carry `gate` (board while boarding(),
 *                                         leave while docked())
 *   3. rail station              track    seats come from userData.railLine; leave at docked()
 *   4. park_carousel             rotor
 *   5. park_swing_ride           rotor    chairs swing outward: tilt in part
 *   6. park_teacups              rotor    cups spin fast: damp the heading strongly
 *   7. water slides              track    no seats: follow the slide polyline in Dreamers
 * Adding one: a profile here, then check boardingSeat() and canLeave() for its kind.
 */
export const RIDE_PROFILES: Readonly<Record<string, RideProfile>> = {
  park_ferris_wheel_large: { kind: 'gondola', label: 'Großes Riesenrad', eyeLift: 0.115, boardingWindow: 0.3 }
};

/** Share of a car's pitch and bank a track camera follows. */
const TRACK_COMFORT = 0.45;
/** Share of a rotor seat's tilt (swing chairs) the camera follows. */
const ROTOR_COMFORT = 0.35;

/** The kind of a seat a Träumer took, from the anchor alone. */
export function seatKind(seat: SeatAnchor): RideKind {
  if (seat.gate) return 'track';
  return seat.pose === 'ride' ? 'rotor' : 'gondola';
}

const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const right = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * Heading, pitch and bank of a camera riding in this seat, written into view.
 * The seat object's world matrix must be current. facing -1 looks backwards.
 */
export function seatView(seat: SeatAnchor, kind: RideKind, view: EyeView, facing = 1): void {
  const m = seat.object.matrixWorld;
  const f = forward.copy(seat.face).transformDirection(m).multiplyScalar(facing);
  view.heading = Math.atan2(f.x, f.z);
  view.pitch = 0;
  view.roll = 0;
  if (kind === 'gondola') return;
  const comfort = kind === 'track' ? TRACK_COMFORT : ROTOR_COMFORT;
  // Pitch from the forward axis, bank from how far the seat's up leans sideways
  view.pitch = Math.asin(THREE.MathUtils.clamp(f.y, -1, 1)) * comfort;
  up.set(0, 1, 0).transformDirection(m);
  right.crossVectors(f, WORLD_UP);
  if (right.lengthSq() > 1e-6) view.roll = -Math.asin(THREE.MathUtils.clamp(up.dot(right.normalize()), -1, 1)) * comfort;
}

/** One ride of the player in one seat. Holds no simulation state of its own. */
export class RideSession {
  /** The seat's world height at boarding, near the bottom of the ride. */
  private readonly lowest: number;
  private readonly view: EyeView = {
    position: new THREE.Vector3(), heading: 0, pitch: 0, roll: 0, grounded: false, moving: false, gone: false
  };
  private readonly eye = new THREE.Vector3();

  constructor(
    readonly buildingId: string,
    readonly profile: RideProfile,
    readonly seat: SeatAnchor,
    /** Which way of the seat's facing axis the player looks: 1 forward, -1 back. */
    private readonly facing: number,
    /** Where the player stood before boarding, to step off there again. */
    readonly exit: THREE.Vector3,
    readonly exitYaw: number
  ) {
    this.eye.copy(seat.local);
    this.eye.y += profile.eyeLift;
    this.lowest = seatWorldY(seat);
  }

  /** The eye pose for this frame; call after the ride animations have run. */
  pose(): EyeView {
    const object = this.seat.object;
    object.updateWorldMatrix(true, false);
    const view = this.view;
    view.position.copy(this.eye).applyMatrix4(object.matrixWorld);
    seatView(this.seat, this.profile.kind, view, this.facing);
    return view;
  }

  /** Safe to step on or off right now. */
  canLeave(): boolean {
    switch (this.profile.kind) {
      case 'gondola': return seatWorldY(this.seat) < this.lowest + this.profile.boardingWindow;
      case 'track': return this.seat.gate ? this.seat.gate.docked() : false;
      case 'rotor': return true;
    }
  }
}

const probe = new THREE.Vector3();

export function seatWorldY(seat: SeatAnchor): number {
  seat.object.updateWorldMatrix(true, false);
  return probe.copy(seat.local).applyMatrix4(seat.object.matrixWorld).y;
}

/**
 * The free seat to board for this kind of ride: the lowest cabin of a wheel, a car
 * standing at the station, any rotor seat. Null when none can be boarded now.
 */
export function boardingSeat(
  seats: readonly SeatAnchor[], kind: RideKind, isTaken: (seat: SeatAnchor) => boolean
): SeatAnchor | null {
  let best: SeatAnchor | null = null, bestY = Infinity;
  for (const seat of seats) {
    if (seat.pose === 'sit' || isTaken(seat)) continue;
    if (kind === 'gondola' && seat.pose !== 'pod') continue;
    if (kind === 'track' && !seat.gate?.boarding()) continue;
    const y = kind === 'gondola' ? seatWorldY(seat) : 0;
    if (y < bestY) {
      bestY = y;
      best = seat;
    }
  }
  return best;
}

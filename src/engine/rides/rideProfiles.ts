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
  /**
   * Rotor rides with seats far apart (playground): how close the player must stand
   * to a seat to take it; the nearest free seat is boarded. Default: anywhere nearby.
   */
  reach?: number;
  /**
   * Player camera only, 0..1 (use above 0.5): how far the heading follows the bearing
   * of the ride's centre instead of the seat's own facing. For seats that spin fast
   * about themselves (teacups); the blend is by vector, so it never snaps.
   */
  headingComfort?: number;
  /** Boarding and leaving texts of this ride, over the per-kind ones in RIDE_TEXTS. */
  texts?: Partial<RideTexts>;
  /** Notice when no seat can be taken right now, over the default of the kind. */
  noSeat?: string;
}

export interface RideTexts { resting: string; moving: string; wait: string }

/**
 * Rides the player can board, by building type. Planned order and kinds:
 *   1. park_ferris_wheel_large  gondola  (done)
 *   2. coaster station           track    seats carry `gate` (board while boarding(),
 *                                         leave while docked())
 *   3. rail station              track    seats come from userData.railLine; leave at docked()
 *   4. park_carousel             rotor    (done) horses and inner seats, no gate: any time
 *   5. park_swing_ride           rotor    (done) seats carry `gate`: board while boarding(),
 *                                         leave while docked(); chairs swing outward, tilt
 *                                         in part (ROTOR_COMFORT: roll about 0.16 rad)
 *   6. park_teacups              rotor    (done) gated like the swing ride; cups spin fast,
 *                                         so headingComfort pulls the heading to the centre
 *   7. water slides              track    no seats: follow the slide polyline in Dreamers
 * Adding one: a profile here, then check boardingSeat() and canLeave() for its kind.
 * Gated swing and teacup seats set `kind: 'rotor'` so a watched Träumer is followed
 * as on a rotor (seatKind), not as in a coaster car.
 */
export const RIDE_PROFILES: Readonly<Record<string, RideProfile>> = {
  park_ferris_wheel_large: { kind: 'gondola', label: 'Großes Riesenrad', eyeLift: 0.115, boardingWindow: 0.3 },
  // Swings, seesaw, roundabout and spring duck: the seat beside the player
  park_playground: { kind: 'rotor', label: 'Spielplatz', eyeLift: 0.1, boardingWindow: 0, reach: 0.55 },
  // Coasters: the built circuit and a station with its own drawn track. Board while
  // the train loads, step off when it is back in the station.
  park_coaster: { kind: 'track', label: 'Achterbahn', eyeLift: 0.1, boardingWindow: 0 },
  park_coaster_station: { kind: 'track', label: 'Achterbahn', eyeLift: 0.1, boardingWindow: 0 },
  // Eye lifts are in the seat object's local units: the horses are scaled 1.3, so 0.09 is
  // about 0.117 in the world; the inner seats sit on the unscaled rotor
  park_carousel: {
    kind: 'rotor', label: 'Karussell', eyeLift: 0.09, boardingWindow: 0,
    texts: { resting: 'Das Karussell dreht sich. Absteigen geht jederzeit.' }
  },
  park_swing_ride: {
    kind: 'rotor', label: 'Kettenkarussell', eyeLift: 0.1, boardingWindow: 0,
    texts: {
      resting: 'Die Fahrt hält. Absteigen ist jetzt möglich.', moving: 'Die Ketten tragen dich im weiten Bogen.',
      wait: 'Absteigen geht, sobald das Kettenkarussell wieder hält.'
    },
    noSeat: 'Gerade kann niemand einsteigen. Warte, bis das Kettenkarussell wieder hält.'
  },
  park_teacups: {
    kind: 'rotor', label: 'Teetassen', eyeLift: 0.1, boardingWindow: 0, headingComfort: 0.8,
    texts: {
      resting: 'Die Tassen stehen still. Absteigen ist jetzt möglich.', moving: 'Die Tasse dreht sich.',
      wait: 'Absteigen geht, sobald die Tassen stillstehen.'
    },
    noSeat: 'Gerade kann niemand einsteigen. Warte, bis die Tassen wieder stillstehen.'
  }
};

/** What the ride bar says while riding, by kind: at rest, under way, and why leaving must wait. */
export const RIDE_TEXTS: Readonly<Record<RideKind, RideTexts>> = {
  gondola: {
    resting: 'Die Gondel ist unten.', moving: 'Die Gondel steigt über Haven.',
    wait: 'Aussteigen geht, sobald die Gondel unten ist.'
  },
  track: {
    resting: 'Der Wagen steht in der Station.', moving: 'Die Fahrt läuft.',
    wait: 'Aussteigen geht, sobald der Wagen wieder in der Station hält.'
  },
  rotor: {
    resting: 'Absteigen geht jederzeit.', moving: 'Die Fahrt läuft.',
    wait: 'Absteigen geht, sobald die Fahrt hält.'
  }
};

/** Share of a car's pitch and bank a track camera follows. */
const TRACK_COMFORT = 0.45;
/** Share of a rotor seat's tilt (swing chairs) the camera follows. */
const ROTOR_COMFORT = 0.35;

/** The kind of a seat a Träumer took, from the anchor alone. */
export function seatKind(seat: SeatAnchor): RideKind {
  if (seat.kind) return seat.kind;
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
  /** World position of the ride's origin (its centre), for headingComfort. */
  private readonly centre = new THREE.Vector3();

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
    if (profile.headingComfort) {
      // The ancestor that reported the seat is the ride's root
      let root: THREE.Object3D = seat.object;
      while (root.parent && !(root.userData.seats as SeatAnchor[] | undefined)?.includes(seat)) root = root.parent;
      root.updateWorldMatrix(true, false);
      this.centre.setFromMatrixPosition(root.matrixWorld);
    }
  }

  /** The eye pose for this frame; call after the ride animations have run. */
  pose(): EyeView {
    const object = this.seat.object;
    object.updateWorldMatrix(true, false);
    const view = this.view;
    view.position.copy(this.eye).applyMatrix4(object.matrixWorld);
    seatView(this.seat, this.profile.kind, view, this.facing);
    const comfort = this.profile.headingComfort;
    if (comfort) {
      // Blend the seat's heading with the bearing of the centre as vectors: a fast
      // spinning cup then turns the view slowly, and it cannot snap at any angle
      const dx = this.centre.x - view.position.x, dz = this.centre.z - view.position.z;
      if (dx * dx + dz * dz > 1e-6) {
        const inv = comfort / Math.hypot(dx, dz);
        const bx = dx * inv + Math.sin(view.heading) * (1 - comfort);
        const bz = dz * inv + Math.cos(view.heading) * (1 - comfort);
        view.heading = Math.atan2(bx, bz);
      }
    }
    return view;
  }

  /** Safe to step on or off right now. */
  canLeave(): boolean {
    switch (this.profile.kind) {
      case 'gondola': return seatWorldY(this.seat) < this.lowest + this.profile.boardingWindow;
      case 'track': return this.seat.gate ? this.seat.gate.docked() : false;
      case 'rotor': return this.seat.gate ? this.seat.gate.docked() : true;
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
  seats: readonly SeatAnchor[], kind: RideKind, isTaken: (seat: SeatAnchor) => boolean,
  near?: THREE.Vector3, reach = Infinity
): SeatAnchor | null {
  let best: SeatAnchor | null = null, bestScore = Infinity;
  for (const seat of seats) {
    if (seat.pose === 'sit' || isTaken(seat)) continue;
    if (kind === 'gondola' && seat.pose !== 'pod') continue;
    if (kind === 'track' && !seat.gate?.boarding()) continue;
    // Gated rotors (swing ride, teacups) load like a train; ungated ones are open
    if (kind === 'rotor' && seat.gate && !seat.gate.boarding()) continue;
    let score = 0;
    if (kind === 'gondola') score = seatWorldY(seat);
    else if (near) {
      // Rotor: the seat closest to where the player stands, within reach
      seatWorldPosition(seat, probe);
      score = Math.hypot(probe.x - near.x, probe.z - near.z);
      if (score > reach) continue;
    }
    if (score < bestScore) {
      bestScore = score;
      best = seat;
    }
  }
  return best;
}

function seatWorldPosition(seat: SeatAnchor, out: THREE.Vector3): THREE.Vector3 {
  seat.object.updateWorldMatrix(true, false);
  return out.copy(seat.local).applyMatrix4(seat.object.matrixWorld);
}

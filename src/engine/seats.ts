import * as THREE from 'three';

/**
 * A place where a Träumer can sit or ride, reported by a building builder in
 * `group.userData.seats`. Positions are local to `object`, so seats on moving
 * parts (carousel rotor, Ferris wheel pods) travel with them.
 */
export interface SeatAnchor {
  object: THREE.Object3D;
  local: THREE.Vector3;
  /** Direction the sitter looks, in the object's local space. */
  face: THREE.Vector3;
  /** sit: walk there and sit down; ride: appear on a moving seat; pod: stand in a cabin. */
  pose: 'sit' | 'ride' | 'pod';
  /** Name of the ride seat for the player's boarding prompt (Schaukel, Wippe ...). */
  label?: string;
  /**
   * Rides that load at a station: riders walk to the car while `boarding()`,
   * climb in while it is `docked()` and get out once `lap()` has moved on.
   */
  gate?: { boarding(): boolean; docked(): boolean; lap(): number };
  /** Gated seats that are not coaster cars (swing ride, teacups): ride them as a rotor. */
  kind?: 'rotor';
}

/**
 * A railway line for the Träumer: which station the train stands at and the
 * seats in its cars. Reported by the line's first station in `userData.railLine`.
 */
export interface RailLine {
  /** Station building id per stop, in timetable order (null: a turning point). */
  stations: (string | null)[];
  /** Distance along the line of each stop, in tiles, for estimating trips. */
  at: number[];
  closed: boolean;
  /** Length of the whole line. */
  length: number;
  /** Seats in the cars; `object` is the car. */
  seats: SeatAnchor[];
  /** Stop the train is standing at, or -1 while it runs. */
  docked(): number;
  /** Standing there with time left to climb in. */
  boarding(): number;
  /** Counts every arrival at a stop. */
  arrivals(): number;
}

export function addSeat(group: THREE.Object3D, seat: SeatAnchor): void {
  const list = (group.userData.seats as SeatAnchor[] | undefined) ?? [];
  list.push(seat);
  group.userData.seats = list;
}

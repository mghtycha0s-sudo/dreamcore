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
  /**
   * Rides that load at a station: riders walk to the car while `boarding()`,
   * climb in while it is `docked()` and get out once `lap()` has moved on.
   */
  gate?: { boarding(): boolean; docked(): boolean; lap(): number };
}

export function addSeat(group: THREE.Object3D, seat: SeatAnchor): void {
  const list = (group.userData.seats as SeatAnchor[] | undefined) ?? [];
  list.push(seat);
  group.userData.seats = list;
}

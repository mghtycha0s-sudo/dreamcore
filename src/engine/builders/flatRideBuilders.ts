import * as THREE from 'three';
import type { SeatAnchor } from '../seats';

/*
 * The shared ride cycle of the flat rides. The original lacquered Kettenkarussell
 * and Teetassen that lived here are in legacy/originalFlatRides.ts.
 */

const LOAD_TIME = 11;
/** Boarding closes this long before the start: the far seats are a walk away. */
const WALK_IN = 5;

/**
 * Loading, spinning up, running and slowing down, over and over. `travel` is
 * the distance covered so far in seconds at full speed; it never jumps, so a
 * ride comes to rest and later starts again from exactly where it stopped.
 */
export function rideCycle(seed: number, up: number, run: number, down: number) {
  const cycle = LOAD_TIME + up + run + down;
  const perCycle = up / 2 + run + down / 2;
  const offset = (seed % 97) * 0.37;
  let clock = 0;
  const phase = () => (clock + offset) % cycle;
  const gate: NonNullable<SeatAnchor['gate']> = {
    boarding: () => phase() < LOAD_TIME - WALK_IN,
    docked: () => phase() < LOAD_TIME,
    lap: () => Math.floor((clock + offset) / cycle)
  };
  // Integral of smoothstep from 0 to x
  const eased = (x: number) => x * x * x - x * x * x * x / 2;
  const at = (elapsed: number): { speed: number; travel: number } => {
    clock = elapsed;
    const t = phase() - LOAD_TIME;
    let speed = 0, travel = 0;
    if (t >= up + run) {
      const x = Math.min(1, (t - up - run) / down);
      speed = 1 - THREE.MathUtils.smoothstep(x, 0, 1);
      travel = up / 2 + run + down * (x - eased(x));
    } else if (t >= up) {
      speed = 1;
      travel = up / 2 + (t - up);
    } else if (t > 0) {
      speed = THREE.MathUtils.smoothstep(t / up, 0, 1);
      travel = up * eased(t / up);
    }
    return { speed, travel: gate.lap() * perCycle + travel };
  };
  return { gate, at };
}

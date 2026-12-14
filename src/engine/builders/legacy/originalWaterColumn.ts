import type * as THREE from 'three';
import { waterColumn } from '../liminalBuilders';

/*
 * Legacy (retired with the Surreal-Test toggle on 2026-12-13): the water column
 * with its cloud, as drawn in "Original" mode. The registry now uses
 * buildPlainWaterColumn (liminalBuilders.ts).
 */
export function ORIGINAL_buildWaterColumnMesh(seed: number): THREE.Group {
  return waterColumn(seed, true);
}

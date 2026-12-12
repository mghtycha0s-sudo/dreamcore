import type { BuildingDefinition } from './buildingRegistry';
import { setSurrealFlag, surrealMode } from './surrealFlag';
import { buildBuiltCarousel } from './builders/surreal/builtCarousel';
import { buildSurrealChapel } from './builders/surreal/surrealChapel';
import { buildBuiltCoaster } from './builders/surreal/builtCoaster';
import { buildPlainWaterColumn } from './builders/liminalBuilders';
import { buildBuiltFerrisWheel, buildBuiltGrandFerrisWheel } from './builders/surreal/builtFerrisWheel';
import { buildBuiltTeacups } from './builders/surreal/builtTeacups';
import { buildBuiltSwingRide } from './builders/surreal/builtSwingRide';

/*
 * Non-destructive A/B preview: in "Surreal-Test" mode a few building types are
 * drawn by alternative builders. Only the 3D look changes; types, positions,
 * rotations, seeds and saved games stay exactly as they are, and the original
 * builders remain in place for "Original" mode.
 */

type BuildMesh = BuildingDefinition['buildMesh'];

const REDESIGNS: Record<string, BuildMesh> = {
  // "Terrassenbahn", built like the houses (the mystical "Portalbahn" stays in surrealCoaster.ts)
  park_coaster: buildBuiltCoaster,
  // Built like the houses; the mystical versions stay in surrealCarousel/-Teacups/-SwingRide.ts
  park_carousel: buildBuiltCarousel,
  dream_chapel: buildSurrealChapel,
  // The water column without its cloud (the lighthouse is its own building now)
  water_column: buildPlainWaterColumn,
  // "Bogenrad", built like the houses (the mystical "Mondrad" stays in surrealFerrisWheel.ts)
  park_ferris_wheel: buildBuiltFerrisWheel,
  park_ferris_wheel_large: buildBuiltGrandFerrisWheel,
  park_teacups: buildBuiltTeacups,
  park_swing_ride: buildBuiltSwingRide
};

export { surrealMode } from './surrealFlag';

export function setSurrealRedesign(on: boolean): void {
  setSurrealFlag(on);
}

/** Whether this type is currently drawn by its Surreal-Test builder. */
export function redesignActive(type: string): boolean {
  return surrealMode() && type in REDESIGNS;
}

/** The builder to use for a definition in the current mode. */
export function meshBuilder(def: BuildingDefinition): BuildMesh {
  return (surrealMode() && REDESIGNS[def.id]) || def.buildMesh;
}

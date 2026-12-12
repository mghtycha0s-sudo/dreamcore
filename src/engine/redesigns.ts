import type { BuildingDefinition } from './buildingRegistry';
import { buildDreamGroveMesh } from './builders/natureBuilder';
import { buildDreamPathMesh } from './builders/dreamPathBuilder';
import { buildOculusSanctuary } from './builders/templeBuilder';
import { setSurrealFlag, surrealMode } from './surrealFlag';
import { buildBuiltCarousel } from './builders/surreal/builtCarousel';
import { buildSurrealChapel } from './builders/surreal/surrealChapel';
import { buildSurrealCoaster } from './builders/surreal/surrealCoaster';
import { buildFloatingRockMesh, buildPlainWaterColumn } from './builders/liminalBuilders';
import { buildBuiltTeacups } from './builders/surreal/builtTeacups';
import { buildBuiltSwingRide } from './builders/surreal/builtSwingRide';

/*
 * Non-destructive A/B preview: in "Surreal-Test" mode a few building types are
 * drawn by alternative builders. Only the 3D look changes; types, positions,
 * rotations, seeds and saved games stay exactly as they are, and the original
 * builders remain in place for "Original" mode.
 */

type BuildMesh = BuildingDefinition['buildMesh'];

// Independent of the architectural redesign. The same choice drives the world,
// the placement ghost and the thumbnail cache.
const PLANTED = {
  dream_grove: buildDreamGroveMesh,
  dream_path: buildDreamPathMesh,
  floating_rock: buildFloatingRockMesh,
  oculus_sanctuary: buildOculusSanctuary
};

export function hasGardenPlants(type: string): type is keyof typeof PLANTED {
  return Object.hasOwn(PLANTED, type);
}

const REDESIGNS: Record<string, BuildMesh> = {
  park_coaster: buildSurrealCoaster,
  // Built like the houses; the mystical versions stay in surrealCarousel/-Teacups/-SwingRide.ts
  park_carousel: buildBuiltCarousel,
  dream_chapel: buildSurrealChapel,
  // The water column without its cloud (the lighthouse is its own building now)
  water_column: buildPlainWaterColumn,
  // Riesenrad: the original in both views (user's choice). Blütenrad and Ufer-Rad
  // are their own buildings. Studies kept as files: "Lichterrad" (lightFerrisWheel.ts),
  // "Laternenrad" (lanternWheel.ts), "Bogenrad" (builtFerrisWheel.ts), "Mondrad" (surrealFerrisWheel.ts)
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

/**
 * The builder to use for a definition in the current mode. A design picked in
 * the build menu wins in both views; buildings without one keep the old A/B
 * behaviour.
 */
export function meshBuilder(def: BuildingDefinition, design?: string, softVegetation = true): BuildMesh {
  const chosen = design ? def.designs?.find(d => d.id === design) : undefined;
  if (chosen) return chosen.buildMesh;
  if (softVegetation && hasGardenPlants(def.id)) {
    const build = PLANTED[def.id];
    return (seed, level, context) => build(seed, level, context, true);
  }
  return (surrealMode() && REDESIGNS[def.id]) || def.buildMesh;
}

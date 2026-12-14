import type { BuildingDefinition } from './buildingRegistry';
import { setSurrealFlag, surrealMode } from './surrealFlag';
/*
 * Non-destructive A/B preview: in "Surreal-Test" mode a few building types are
 * drawn by alternative builders. Only the 3D look changes; types, positions,
 * rotations, seeds and saved games stay exactly as they are, and the original
 * builders remain in place for "Original" mode.
 */

type BuildMesh = BuildingDefinition['buildMesh'];

// Empty since the Surreal-Test toggle was retired (2026-12-13): the surreal
// builders are now each type's own buildMesh in buildingRegistry.ts. Before:
// park_coaster → buildSurrealCoaster, park_carousel → buildBuiltCarousel,
// dream_chapel → buildSurrealChapel, water_column → buildPlainWaterColumn,
// park_teacups → buildBuiltTeacups, park_swing_ride → buildBuiltSwingRide.
// The original builders are in builders/legacy/ (see docs/optik-aenderungen.md §54).
const REDESIGNS: Record<string, BuildMesh> = {};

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
export function meshBuilder(def: BuildingDefinition, design?: string): BuildMesh {
  const chosen = design ? def.designs?.find(d => d.id === design) : undefined;
  if (chosen) return chosen.buildMesh;
  return (surrealMode() && REDESIGNS[def.id]) || def.buildMesh;
}

/*
 * The "Surreal-Test" switch on its own, with no imports, so any builder can
 * read it without pulling `redesigns.ts` (and through it every redesign
 * builder) into its import graph. That had made a cycle in which
 * `houseModuleBuilder.ts` could run before `buildingBuilders.ts` finished.
 */

/**
 * The Surreal-Test toggle is retired (2026-12-13): its button is gone and the
 * surreal look is the only one. The original builders and palettes are all
 * still in the code; set this to false (and bring the button back in
 * HudOverlay.vue, see docs/optik-aenderungen.md §53) to switch again.
 */
export const SURREAL_ALWAYS_ON = true;

let surreal = true;

export function setSurrealFlag(on: boolean): void {
  surreal = SURREAL_ALWAYS_ON ? true : on;
}

/**
 * Whether the Surreal-Test look is on. Original builders may read this to
 * switch small things (palettes, fewer roof parts) without a separate builder;
 * every building is rebuilt when it changes.
 */
export function surrealMode(): boolean {
  return surreal;
}

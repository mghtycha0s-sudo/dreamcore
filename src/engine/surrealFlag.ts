/*
 * The "Surreal-Test" switch on its own, with no imports, so any builder can
 * read it without pulling `redesigns.ts` (and through it every redesign
 * builder) into its import graph. That had made a cycle in which
 * `houseModuleBuilder.ts` could run before `buildingBuilders.ts` finished.
 */

let surreal = true;

export function setSurrealFlag(on: boolean): void {
  surreal = on;
}

/**
 * Whether the Surreal-Test look is on. Original builders may read this to
 * switch small things (palettes, fewer roof parts) without a separate builder;
 * every building is rebuilt when it changes.
 */
export function surrealMode(): boolean {
  return surreal;
}

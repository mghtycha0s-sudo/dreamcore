import { fbm2D } from '../utils/prng';

export const WORLD_PRESETS = [
  { id: 'river', name: 'Flusstal', description: 'Ein Fluss schlängelt sich vom Vulkan bis zur Abbruchkante.' },
  { id: 'mountains', name: 'Breites Bergtal', description: 'Ein ebener Talboden für Siedlungen und Bahn, flankiert von zwei Hangplateaus.' },
  { id: 'lakes', name: 'Seeufer', description: 'Ein See am Kartenrand mit langem Ufer und viel zusammenhängendem Bauland.' },
  { id: 'custom', name: 'Eigene Karte', description: 'Wasser, Hügel und die Form der Landschaft selbst einstellen.' }
] as const;

export type WorldPresetId = typeof WORLD_PRESETS[number]['id'];
export const DEFAULT_WORLD_PRESET: WorldPresetId = 'river';

export interface WorldGeneratorSettings {
  seed: number;
  water: number;
  hills: number;
}

export const DEFAULT_GENERATOR_SETTINGS: WorldGeneratorSettings = { seed: 2718, water: 24, hills: 55 };

export function normalizeGeneratorSettings(value?: Partial<WorldGeneratorSettings>): WorldGeneratorSettings {
  const normalize = (input: number | undefined, fallback: number, max: number) =>
    typeof input === 'number' && Number.isFinite(input) ? Math.min(max, Math.max(0, Math.round(input))) : fallback;
  return {
    seed: normalize(value?.seed, DEFAULT_GENERATOR_SETTINGS.seed, 0x7fffffff),
    water: normalize(value?.water, DEFAULT_GENERATOR_SETTINGS.water, 70),
    hills: normalize(value?.hills, DEFAULT_GENERATOR_SETTINGS.hills, 100)
  };
}

export function generateWorldMasks(settings: WorldGeneratorSettings, size: number): {
  waterMask: (0 | 1)[]; levelMask: number[];
} {
  const tiles = Array.from({ length: size * size }, (_, i) => {
    const x = i % size, z = Math.floor(i / size);
    // Broad lowlands join into lakes. A dry rim keeps them inside the island.
    const coast = Math.min(x, z, size - 1 - x, size - 1 - z) < 2;
    return { i, elevation: fbm2D(x * 0.095, z * 0.095, 3, settings.seed), coast };
  });
  const lowest = tiles.filter(tile => !tile.coast).sort((a, b) => a.elevation - b.elevation);
  const wetCount = Math.min(lowest.length, Math.round(tiles.length * settings.water / 100));
  const waterMask = new Array<0 | 1>(tiles.length).fill(0);
  for (const tile of lowest.slice(0, wetCount)) waterMask[tile.i] = 1;
  const shoreline = wetCount ? lowest[wetCount - 1].elevation : 0.19;
  const levelMask = tiles.map(({ i, elevation, coast }) => {
    if (waterMask[i] || coast) return 0;
    const height = Math.max(0, (elevation - shoreline) / Math.max(0.18, 0.86 - shoreline));
    return Math.min(3, Math.floor(height * settings.hills * 0.048));
  });
  return { waterMask, levelMask };
}

export function isWorldPresetId(value: unknown): value is WorldPresetId {
  return WORLD_PRESETS.some(preset => preset.id === value);
}

export function getRiverCenterWorldX(z: number, preset: WorldPresetId = DEFAULT_WORLD_PRESET): number {
  if (preset === 'mountains') {
    const edge = Math.min(1, Math.max(0, (Math.abs(z) - 13) / 7));
    const blend = edge * edge * (3 - 2 * edge);
    const valley = -10.8 + 1.25 * Math.sin(z * 0.17 + 0.4);
    // Keep the original mouth at the rim for existing mountain saves.
    return valley + (originalMountainRiver(z) - valley) * blend;
  }
  return 1.5 + 4.6 * Math.sin(z * 0.12 + 0.2) + 1.3 * Math.sin(z * 0.29 - 0.4);
}

export function getRiverHalfWidth(z: number, preset: WorldPresetId = DEFAULT_WORLD_PRESET): number {
  return (preset === 'mountains' ? 0.93 : 1.35) + 0.3 * Math.sin(z * 0.21 + 1.0);
}

/**
 * How far x lies outside the river's centre line. In the Bergtal the river swings
 * sharply towards its mouths, so a tile counts the whole stretch the centre line
 * covers across its own row. Neighbouring rows then always overlap and the river
 * stays connected edge to edge instead of breaking into diagonal steps.
 */
export function riverDistanceAt(x: number, z: number, preset: WorldPresetId = DEFAULT_WORLD_PRESET): number {
  if (preset !== 'mountains') return Math.abs(x - getRiverCenterWorldX(z, preset));
  let lo = Infinity, hi = -Infinity;
  for (let k = -2; k <= 2; k++) {
    const c = getRiverCenterWorldX(z + k * 0.25, preset);
    lo = Math.min(lo, c);
    hi = Math.max(hi, c);
  }
  return x < lo ? lo - x : x > hi ? x - hi : 0;
}

/** Original Bergtal river test, before the stretch-covering fix (kept for rollback). */
export function ORIGINAL_isMountainRiverAt(x: number, z: number): boolean {
  return Math.abs(x - getRiverCenterWorldX(z, 'mountains')) <= getRiverHalfWidth(z, 'mountains');
}

function inBasin(x: number, z: number, cx: number, cz: number, rx: number, rz: number, phase = 0.7): boolean {
  const u = (x - cx) / rx, v = (z - cz) / rz;
  return u * u + v * v <= 1 + 0.08 * Math.sin(Math.atan2(v, u) * 3 + phase);
}

export function basinChannelZ(x: number): number {
  return 12.6 + 0.7 * Math.sin(x * 0.45);
}

export function isBasinChannelAt(x: number, z: number): boolean {
  return x > -6 && x < getRiverCenterWorldX(z) && Math.abs(z - basinChannelZ(x)) <= 0.62;
}

export function isNaturalWaterAt(x: number, z: number, preset: WorldPresetId = DEFAULT_WORLD_PRESET): boolean {
  if (preset === 'custom') return false;
  if (preset === 'lakes') {
    return inBasin(x, z, 7.8, -12.7, 10.2, 6.2) || inBasin(x, z, 13.6, -14.6, 4.7, 3.9, 2.1);
  }
  if (riverDistanceAt(x, z, preset) <= getRiverHalfWidth(z, preset)) return true;
  if (preset === 'mountains') return inBasin(x, z, 15.8, -13.1, 3.1, 2.3, 2.4);
  if (inBasin(x, z, -10.5, 10.0, 5.6, 4.3)) return true;
  return isBasinChannelAt(x, z);
}

export function presetTerraceAt(x: number, z: number, preset: WorldPresetId): number {
  if (preset !== 'mountains') return 0;
  const west = Math.hypot((x + 16.7) / 5.3, (z + 5.1) / 13.5);
  const east = Math.hypot((x - 16.9) / 7.1, (z - 4.2) / 15.5);
  return terraceFromCrest(west, east);
}

function terraceFromCrest(west: number, east: number): number {
  const crest = Math.min(west, east);
  return crest < 0.36 ? 3 : crest < 0.61 ? 2 : crest < 0.88 ? 1 : 0;
}

function originalMountainRiver(z: number): number {
  return -3.2 + 3.8 * Math.sin(z * 0.13) + 1.1 * Math.sin(z * 0.26 + 0.8);
}

/** Match the old templates exactly so a player-edited landscape is never regenerated. */
export function isUneditedLegacyPreset(preset: WorldPresetId, size: number, water: readonly number[], levels: readonly number[]): boolean {
  if (preset !== 'mountains' && preset !== 'lakes') return false;
  return water.every((cell, i) => {
    const x = i % size - size * 0.5 + 0.5;
    const z = Math.floor(i / size) - size * 0.5 + 0.5;
    if (preset === 'lakes') {
      const wet = inBasin(x, z, -10.6, -7.5, 6.7, 5.3) || inBasin(x, z, 9.5, -4.7, 7.5, 6.5, 2.1)
        || inBasin(x, z, 2.8, 10.1, 8.5, 5.0, -0.5);
      return cell === Number(wet) && levels[i] === 0;
    }
    const wet = Math.abs(x - originalMountainRiver(z)) <= getRiverHalfWidth(z, 'mountains')
      || inBasin(x, z, 12.5, -11.2, 4.3, 3.3, 2.4);
    const west = Math.hypot((x + 15) / 8.5, (z + 11.5) / 11);
    const east = Math.hypot((x - 14) / 10, (z - 4.5) / 12);
    return cell === Number(wet) && levels[i] === (wet ? 0 : terraceFromCrest(west, east));
  });
}

import * as THREE from 'three';

/**
 * The five dream moods the HUD slider runs through. Each holds steady over a
 * band around its key, so the slider has real stops instead of one long blend:
 *   0.0 Pastell-Morgen · 0.25 Heller Traumtag · 0.5 Goldene Stunde
 *   0.75 Dämmerung · 1.0 Tiefe Nacht
 */
export interface MoodLook {
  night: number;
  glow: number;
  exposure: number;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  fillColor: THREE.Color;
  fillIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fogColor: THREE.Color;
  fogDensity: number;
  skyTop: THREE.Color;
  skyBottom: THREE.Color;
  skyGlow: THREE.Color;
  stars: number;
  windowColor: THREE.Color;
  gradeTint: THREE.Color;
  fogPuffColor: THREE.Color;
  fogPuffOpacity: number;
  voidCloud: THREE.Color;
  dustColor: THREE.Color;
  dustOpacity: number;
  bloomStrength: number;
}

interface MoodKey {
  night: number; glow: number; exposure: number;
  sunDir: [number, number, number]; sunColor: number; sunIntensity: number;
  fillColor: number; fillIntensity: number;
  hemiSky: number; hemiGround: number; hemiIntensity: number;
  fogColor: number; fogDensity: number;
  skyTop: number; skyBottom: number; skyGlow: number; stars: number;
  windowColor: number;
  gradeTint: number;
  fogPuffColor: number; fogPuffOpacity: number;
  voidCloud: [number, number, number];
  dustColor: number; dustOpacity: number;
  bloomStrength: number;
}

const MORNING: MoodKey = {
  night: 0, glow: 0.3, exposure: 1.08,
  sunDir: [-0.72, 0.66, -0.22], sunColor: 0xffd2a8, sunIntensity: 2.2,
  fillColor: 0xffc2d4, fillIntensity: 0.3,
  hemiSky: 0xdfe4ff, hemiGround: 0x6f8a6a, hemiIntensity: 1.25,
  fogColor: 0xd6cbea, fogDensity: 0.0018,
  skyTop: 0x8fa8e0, skyBottom: 0xf3c4d6, skyGlow: 0xffe0c0, stars: 0.0,
  windowColor: 0x5a5470,
  gradeTint: 0xfff6f4,
  fogPuffColor: 0xfff0fa, fogPuffOpacity: 0.42,
  voidCloud: [1.6, 1.25, 1.45],
  dustColor: 0xfff0d8, dustOpacity: 0.35,
  bloomStrength: 0.35
};

const DAY: MoodKey = {
  night: 0, glow: 0.1, exposure: 1.05,
  sunDir: [-0.45, 0.86, -0.25], sunColor: 0xfff1dc, sunIntensity: 2.6,
  fillColor: 0xd8e4ff, fillIntensity: 0.26,
  hemiSky: 0xe8eeff, hemiGround: 0x7a9470, hemiIntensity: 1.35,
  fogColor: 0xd9dcf2, fogDensity: 0.0014,
  skyTop: 0x7fa4e8, skyBottom: 0xd8d4f4, skyGlow: 0xfff2dc, stars: 0.0,
  windowColor: 0x5a5470,
  gradeTint: 0xfffaf6,
  fogPuffColor: 0xffffff, fogPuffOpacity: 0.35,
  voidCloud: [1.7, 1.45, 1.6],
  dustColor: 0xfff8ea, dustOpacity: 0.25,
  bloomStrength: 0.28
};

const GOLDEN: MoodKey = {
  night: 0.12, glow: 0.55, exposure: 1.1,
  sunDir: [-0.82, 0.36, -0.2], sunColor: 0xffb878, sunIntensity: 2.8,
  fillColor: 0xff9fb8, fillIntensity: 0.32,
  hemiSky: 0xf0c4d8, hemiGround: 0x6a7448, hemiIntensity: 1.15,
  fogColor: 0xe8b8c4, fogDensity: 0.002,
  skyTop: 0x6a6ac0, skyBottom: 0xf6a8a8, skyGlow: 0xffc890, stars: 0.05,
  windowColor: 0x4a4060,
  gradeTint: 0xfff0e6,
  fogPuffColor: 0xffe0d8, fogPuffOpacity: 0.45,
  voidCloud: [2.0, 1.3, 1.25],
  dustColor: 0xffd8a8, dustOpacity: 0.5,
  bloomStrength: 0.45
};

const DUSK: MoodKey = {
  night: 0.45, glow: 0.8, exposure: 1.12,
  sunDir: [-0.72, 0.52, -0.3], sunColor: 0xffd0a8, sunIntensity: 2.6,
  fillColor: 0xffa8c8, fillIntensity: 0.28,
  hemiSky: 0xa9a2e6, hemiGround: 0x4d6a4a, hemiIntensity: 1.05,
  fogColor: 0x3a3170, fogDensity: 0.0022,
  skyTop: 0x161445, skyBottom: 0x2c2468, skyGlow: 0xc07a9a, stars: 0.6,
  windowColor: 0x3a3350,
  gradeTint: 0xfff8f6,
  fogPuffColor: 0xe6d8ff, fogPuffOpacity: 0.45,
  voidCloud: [1.9, 1.05, 1.35],
  dustColor: 0xffe2c4, dustOpacity: 0.55,
  bloomStrength: 0.55
};

const NIGHT: MoodKey = {
  night: 1, glow: 1.0, exposure: 1.12,
  sunDir: [-0.6, 0.7, -0.35], sunColor: 0xa9b6ff, sunIntensity: 0.9,
  fillColor: 0xb18cff, fillIntensity: 0.3,
  hemiSky: 0x5a62b0, hemiGround: 0x24342c, hemiIntensity: 0.9,
  fogColor: 0x15143a, fogDensity: 0.0028,
  skyTop: 0x0b0c2a, skyBottom: 0x22184a, skyGlow: 0x8a7aff, stars: 1.0,
  windowColor: 0x2a2440,
  gradeTint: 0xeef0ff,
  fogPuffColor: 0xa8a0e8, fogPuffOpacity: 0.4,
  voidCloud: [1.3, 0.95, 2.0],
  dustColor: 0xd8d4ff, dustOpacity: 0.75,
  bloomStrength: 0.75
};

const c = (hex: number) => new THREE.Color(hex);
const lerpC = (a: number, b: number, t: number) => c(a).lerp(c(b), t);
const lerpN = THREE.MathUtils.lerp;

const KEYS = [MORNING, DAY, GOLDEN, DUSK, NIGHT];
/** Fraction of each segment, at either end, where the mood holds still. */
const HOLD = 0.22;

export function moodLook(t: number): MoodLook {
  const m = THREE.MathUtils.clamp(t, 0, 1) * (KEYS.length - 1);
  const i = Math.min(KEYS.length - 2, Math.floor(m));
  const a = KEYS[i], b = KEYS[i + 1];
  const k = THREE.MathUtils.clamp((m - i - HOLD) / (1 - 2 * HOLD), 0, 1);
  const f = k * k * (3 - 2 * k);
  return {
    night: lerpN(a.night, b.night, f),
    glow: lerpN(a.glow, b.glow, f),
    exposure: lerpN(a.exposure, b.exposure, f),
    sunDir: new THREE.Vector3(...a.sunDir).lerp(new THREE.Vector3(...b.sunDir), f).normalize(),
    sunColor: lerpC(a.sunColor, b.sunColor, f),
    sunIntensity: lerpN(a.sunIntensity, b.sunIntensity, f),
    fillColor: lerpC(a.fillColor, b.fillColor, f),
    fillIntensity: lerpN(a.fillIntensity, b.fillIntensity, f),
    hemiSky: lerpC(a.hemiSky, b.hemiSky, f),
    hemiGround: lerpC(a.hemiGround, b.hemiGround, f),
    hemiIntensity: lerpN(a.hemiIntensity, b.hemiIntensity, f),
    fogColor: lerpC(a.fogColor, b.fogColor, f),
    fogDensity: lerpN(a.fogDensity, b.fogDensity, f),
    skyTop: lerpC(a.skyTop, b.skyTop, f),
    skyBottom: lerpC(a.skyBottom, b.skyBottom, f),
    skyGlow: lerpC(a.skyGlow, b.skyGlow, f),
    stars: lerpN(a.stars, b.stars, f),
    windowColor: lerpC(a.windowColor, b.windowColor, f),
    gradeTint: lerpC(a.gradeTint, b.gradeTint, f),
    fogPuffColor: lerpC(a.fogPuffColor, b.fogPuffColor, f),
    fogPuffOpacity: lerpN(a.fogPuffOpacity, b.fogPuffOpacity, f),
    voidCloud: new THREE.Color(...a.voidCloud).lerp(new THREE.Color(...b.voidCloud), f),
    dustColor: lerpC(a.dustColor, b.dustColor, f),
    dustOpacity: lerpN(a.dustOpacity, b.dustOpacity, f),
    bloomStrength: lerpN(a.bloomStrength, b.bloomStrength, f)
  };
}

export const MOOD_PRESETS = [
  { value: 0, label: 'Pastell-Morgen', short: 'Morgen' },
  { value: 0.25, label: 'Heller Traumtag', short: 'Tag' },
  { value: 0.5, label: 'Goldene Stunde', short: 'Gold' },
  { value: 0.75, label: 'Dämmerung', short: 'Dämmerung' },
  { value: 1, label: 'Tiefe Nacht', short: 'Nacht' }
] as const;

/** Name of the mood closest to t. */
export function describeMood(t: number): string {
  return MOOD_PRESETS[Math.round(THREE.MathUtils.clamp(t, 0, 1) * (MOOD_PRESETS.length - 1))].label;
}

/** The false mirror reflects the mood half a day away (night shows golden light, day shows dusk). */
export function mirrorMood(t: number): number {
  return (THREE.MathUtils.clamp(t, 0, 1) + 0.5) % 1;
}

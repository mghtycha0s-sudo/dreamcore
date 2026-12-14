import * as THREE from 'three';
import { LUNAR_DAYS, MOOD_CYCLE_END } from '../state/worldState';

/**
 * The five dream moods the HUD slider runs through. Each holds steady over a
 * band around its key, so the slider has real stops instead of one long blend:
 *   0.0 Pastell-Morgen · 0.25 Heller Traumtag · 0.5 Goldene Stunde
 *   0.75 Dämmerung · 1.0 Tiefe Nacht · then Morgengrauen back into the morning
 * The day is a circle: past 1.0 the night turns into dawn and at MOOD_CYCLE_END
 * (1.25) it is morning again, like 0.
 */
export interface MoodLook {
  /** Eased palette position, from morning (0) through night (4) to the next morning (5). */
  palettePosition: number;
  night: number;
  glow: number;
  exposure: number;
  /** Direction towards the light that casts shadows: the sun, or the moon after sunset. */
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  /** Direction towards the sun itself, also below the horizon. */
  sunPosition: THREE.Vector3;
  /** Sun height above the horizon in radians (negative at night). */
  sunElevation: number;
  /** The shadow-casting light is the moon. */
  moonLit: boolean;
  /** Direction towards the moon, also below the horizon. */
  moonPosition: THREE.Vector3;
  /** 0 new moon, 0.5 full moon. */
  moonPhase: number;
  /** Lit share of the moon's face, 0..1. */
  moonIllumination: number;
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
  mistColor: THREE.Color;
  mistDensity: number;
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
  mistColor: number; mistDensity: number;
  dustColor: number; dustOpacity: number;
  bloomStrength: number;
}

const MORNING: MoodKey = {
  night: 0, glow: 0.3, exposure: 1.08,
  sunDir: [-0.72, 0.66, -0.22], sunColor: 0xffd2a8, sunIntensity: 2.2,
  fillColor: 0xffc2d4, fillIntensity: 0.3,
  hemiSky: 0xdfe4ff, hemiGround: 0x6f8a6a, hemiIntensity: 1.25,
  fogColor: 0xd6cbea, fogDensity: 0.0018,
  skyTop: 0x9a9ee2, skyBottom: 0xf3c4d6, skyGlow: 0xffe0c0, stars: 0.0,
  windowColor: 0x5a5470,
  gradeTint: 0xfff6f4,
  mistColor: 0xfff0fa, mistDensity: 0.42,
  dustColor: 0xfff0d8, dustOpacity: 0.35,
  bloomStrength: 0.35
};

const DAY: MoodKey = {
  night: 0, glow: 0.1, exposure: 1.05,
  sunDir: [-0.45, 0.86, -0.25], sunColor: 0xfff1dc, sunIntensity: 2.6,
  fillColor: 0xd8e4ff, fillIntensity: 0.26,
  hemiSky: 0xe8eeff, hemiGround: 0x7a9470, hemiIntensity: 1.35,
  fogColor: 0xd9dcf2, fogDensity: 0.0014,
  skyTop: 0x8f98e6, skyBottom: 0xe0d2f4, skyGlow: 0xfff2dc, stars: 0.0,
  windowColor: 0x5a5470,
  gradeTint: 0xfffaf6,
  mistColor: 0xffffff, mistDensity: 0.35,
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
  mistColor: 0xffe0d8, mistDensity: 0.45,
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
  mistColor: 0xe6d8ff, mistDensity: 0.45,
  dustColor: 0xffe2c4, dustOpacity: 0.55,
  bloomStrength: 0.45 // was 0.55, see docs 12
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
  mistColor: 0xa8a0e8, mistDensity: 0.4,
  dustColor: 0xd8d4ff, dustOpacity: 0.75,
  bloomStrength: 0.42 // was 0.75 (too strong at night), see docs 12
};

const c = (hex: number) => new THREE.Color(hex);
const lerpC = (a: number, b: number, t: number) => c(a).lerp(c(b), t);
const lerpN = THREE.MathUtils.lerp;

const KEYS = [MORNING, DAY, GOLDEN, DUSK, NIGHT];

/** Moonlight: the night mood's light, from its curated direction (a real moon follows). */
/** Moonlight: the night mood's colour and strength at full moon. */
const MOON_LIGHT = { color: NIGHT.sunColor, intensity: NIGHT.sunIntensity };
// Only change the light falling on the scene. The sky, fog and grade keep
// their original colours, including when the optional split tone is off.
const BALANCED_KEYS = [MORNING, DAY, {
  ...GOLDEN,
  sunColor: 0xffc594, sunIntensity: 2.64,
  fillColor: 0xffbfd0, fillIntensity: 0.30,
  hemiSky: 0xdcd4fa, hemiGround: 0x647a62, hemiIntensity: 1.18
}, DUSK, NIGHT];

/** Fraction of each segment, at either end, where the mood holds still. */
const HOLD = 0.22;

/**
 * The sun's day arc. It peaks in the Heller Traumtag's curated direction (NOON),
 * rises from the back right of the starting view and sets warm towards the front
 * left. Angle 0 is sunrise, PI sunset; between the moods it moves steadily.
 */
const NOON = new THREE.Vector3(-0.45, 0.86, -0.25).normalize();
const RISE = new THREE.Vector3(-NOON.z, 0, NOON.x).normalize();
/** Arc angle at each mood key, morning to the next morning. */
const ARC: readonly [number, number][] = [
  [0, 0.3], [0.25, Math.PI / 2], [0.5, Math.PI - 0.38], [0.75, Math.PI + 0.15],
  [1, Math.PI + 1.3], [MOOD_CYCLE_END, Math.PI * 2 + 0.3]
];
/** Light fades in and out over this many radians of sun height at the horizon. */
const SUN_FADE = 0.14;
const MOON_FADE = 0.22;

/** Where the sun stands at mood time t, as a unit direction towards it. */
export function sunDirection(t: number, out = new THREE.Vector3()): THREE.Vector3 {
  return arcPoint(sunArcAngle(t), out);
}

function sunArcAngle(t: number): number {
  const u = THREE.MathUtils.clamp(t, 0, MOOD_CYCLE_END);
  let i = 0;
  while (i < ARC.length - 2 && u > ARC[i + 1][0]) i++;
  const [t0, a0] = ARC[i], [t1, a1] = ARC[i + 1];
  return a0 + (a1 - a0) * (u - t0) / (t1 - t0);
}

/** The pole the sun's arc, and with it the starry sky, turns around. */
const SKY_POLE = new THREE.Vector3().crossVectors(RISE, NOON).normalize();
const skyTurn = new THREE.Matrix4();

/**
 * World to star frame at mood time t: the heavens turn with the sun, so the stars
 * rise and set like on Earth and stand the same way at the same hour every night.
 */
export function starRotation(t: number, out: THREE.Matrix3): THREE.Matrix3 {
  return out.setFromMatrix4(skyTurn.makeRotationAxis(SKY_POLE, -sunArcAngle(t)));
}

function arcPoint(angle: number, out: THREE.Vector3): THREE.Vector3 {
  return out.copy(RISE).multiplyScalar(Math.cos(angle)).addScaledVector(NOON, Math.sin(angle));
}

/**
 * The moon's phase: it falls behind the sun by a full turn every LUNAR_DAYS days.
 * Day 0 begins at full moon, so a new Haven keeps its familiar moonlit night.
 */
export function moonPhase(t: number, lunarDay: number): number {
  const p = 0.5 + (lunarDay + THREE.MathUtils.clamp(t, 0, MOOD_CYCLE_END) / MOOD_CYCLE_END) / LUNAR_DAYS;
  return p - Math.floor(p);
}

/**
 * The moon runs the sun's arc, lagging by its phase: new moon stands with the sun,
 * full moon opposite it. Its lit side always faces the sun, so the phase shows by itself.
 */
export function moonDirection(t: number, lunarDay: number, out = new THREE.Vector3()): THREE.Vector3 {
  return arcPoint(sunArcAngle(t) - moonPhase(t, lunarDay) * Math.PI * 2, out);
}

/**
 * Mood time folded onto 0..1 for everything that only knows morning → night
 * (music, Träumer activity, building shaders): the dawn holds the night and
 * turns to morning just as the sun comes up.
 */
export function moodProgress(t: number): number {
  if (t <= 1) return Math.max(0, t);
  const k = THREE.MathUtils.smoothstep((t - 1) / (MOOD_CYCLE_END - 1), 0.7, 1);
  return 1 - k;
}

export function moodLook(t: number, lightBalance: boolean, lunarDay = 0): MoodLook {
  const keys = lightBalance ? BALANCED_KEYS : KEYS;
  // Five segments around the circle; the last one turns the night back into morning
  const m = THREE.MathUtils.clamp(t, 0, MOOD_CYCLE_END) * (keys.length - 1);
  const i = Math.min(keys.length - 1, Math.floor(m));
  const a = keys[i], b = keys[(i + 1) % keys.length];
  const k = THREE.MathUtils.clamp((m - i - HOLD) / (1 - 2 * HOLD), 0, 1);
  const f = k * k * (3 - 2 * k);
  // Day: the sun, faded in and out at the horizon. Night: the moon in the night mood's light.
  const sunPosition = sunDirection(t);
  const sunElevation = Math.asin(THREE.MathUtils.clamp(sunPosition.y, -1, 1));
  const moonLit = sunElevation <= 0;
  const moonPosition = moonDirection(t, lunarDay);
  const phase = moonPhase(t, lunarDay);
  const moonIllumination = (1 - Math.cos(phase * Math.PI * 2)) / 2;
  const moonElevation = Math.asin(THREE.MathUtils.clamp(moonPosition.y, -1, 1));
  // After sunset the moon lights Haven as far as it is up and lit; a new moon leaves the night dark
  const sunIntensity = moonLit
    ? MOON_LIGHT.intensity * (0.2 + 0.8 * moonIllumination)
      * THREE.MathUtils.smoothstep(-sunElevation, 0, MOON_FADE) * THREE.MathUtils.smoothstep(moonElevation, 0, MOON_FADE)
    : lerpN(a.sunIntensity, b.sunIntensity, f) * THREE.MathUtils.smoothstep(sunElevation, 0, SUN_FADE);
  return {
    palettePosition: i + f,
    night: lerpN(a.night, b.night, f),
    glow: lerpN(a.glow, b.glow, f),
    exposure: lerpN(a.exposure, b.exposure, f),
    sunDir: moonLit ? moonPosition.clone() : sunPosition.clone(),
    sunColor: moonLit ? c(MOON_LIGHT.color) : lerpC(a.sunColor, b.sunColor, f),
    sunIntensity,
    sunPosition,
    sunElevation,
    moonLit,
    moonPosition,
    moonPhase: phase,
    moonIllumination,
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
    mistColor: lerpC(a.mistColor, b.mistColor, f),
    mistDensity: lerpN(a.mistDensity, b.mistDensity, f),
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
  const last = MOOD_PRESETS.length - 1;
  const m = THREE.MathUtils.clamp(t, 0, MOOD_CYCLE_END) * last;
  if (m > last + 0.6) return MOOD_PRESETS[0].label;
  if (m > last + 0.25) return 'Morgengrauen';
  return MOOD_PRESETS[Math.min(last, Math.round(m))].label;
}


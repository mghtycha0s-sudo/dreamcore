<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { MOOD_CYCLE_END, ToolId, WorldStateManager } from './state/worldState';
import { moodProgress } from './engine/dreamMoods';
import { DEFAULT_GENERATOR_SETTINGS, DEFAULT_WORLD_PRESET, WORLD_PRESETS, type WorldPresetId } from './state/worldPresets';
import { DEFAULT_GRAPHICS_OPTIONS, type GraphicsOption, type GridMode, HoverInfo, SceneManager } from './engine/SceneManager';
import { reflectionLabels, type ReflectionQuality } from './engine/WaterReflection';
import { AudioManager, DEFAULT_MUSIC_STYLE, type MusicStyle } from './engine/AudioManager';
import type { WakingMode } from './audio/wakingScore';
import type { DreamerInfo } from './engine/Dreamers';
import type { PrismaState } from './engine/Prisma';
import { SURREAL_ALWAYS_ON } from './engine/surrealFlag';
import { DEFAULT_SHOP_VARIANT, type ShopVariant } from './engine/shopVariants';
import HudOverlay, { FloatingTooltipState } from './components/HudOverlay.vue';
import WalkOverlay from './components/WalkOverlay.vue';
import PrismaPanel from './components/PrismaPanel.vue';
import WorldMapPreview from './components/WorldMapPreview.vue';

const canvasContainer = ref<HTMLElement | null>(null);
const worldsDialog = ref<HTMLDialogElement | null>(null);
const activePreset = ref<WorldPresetId>(DEFAULT_WORLD_PRESET);
const savedPresets = ref<WorldPresetId[]>([]);
const importFile = ref<HTMLInputElement | null>(null);
const importMessage = ref('');
const replacePreset = ref<WorldPresetId | null>(null);
const generatorOpen = ref(false);
const replaceGenerated = ref(false);
const generatorSettings = ref({ ...DEFAULT_GENERATOR_SETTINGS });
let pendingImport: ReturnType<WorldStateManager['readImport']> = null;

// Strictly non-reactive engine references (NEVER put Three.js or Audio nodes inside Vue refs!)
let worldState: WorldStateManager | null = null;
let sceneManager: SceneManager | null = null;
let audioManager: AudioManager | null = null;
let unsubscribeWorld: (() => void) | null = null;
let toastTimer: number | null = null;

const activeTool = ref<ToolId | null>(null);
const prisma = ref<PrismaState | null>(null);
const prismaOpen = ref(true);
const shopVariant = ref<ShopVariant>(DEFAULT_SHOP_VARIANT);
// Design picked per building type in the build menu (Riesenrad, Achterbahn), remembered per browser
const DESIGN_KEY = 'dreamcore_design_choices_v1';
function loadDesignChoices(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(DESIGN_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
const designChoices = ref<Record<string, string>>(loadDesignChoices());
const timeOfDay = ref(0.5);
const windStrength = ref(0.4);
// Graphics settings are remembered per browser
const GRAPHICS_KEY = 'dreamcore_graphics_v1';
interface StoredGraphics {
  gridMode?: GridMode;
  reflections?: ReflectionQuality;
  bloom?: boolean;
  // Legacy master switch. Migrate its effective state into extendedMist.
  mist?: boolean;
  mistMode?: 'off' | 'original' | 'banks';
  options?: Partial<Record<GraphicsOption, boolean>>;
}
function loadGraphics(): StoredGraphics {
  try {
    return JSON.parse(localStorage.getItem(GRAPHICS_KEY) ?? '{}') as StoredGraphics;
  } catch {
    return {};
  }
}
const storedGraphics = loadGraphics();
const gridMode = ref<GridMode>(
  storedGraphics.gridMode && ['auto', 'on', 'off'].includes(storedGraphics.gridMode) ? storedGraphics.gridMode : 'auto'
);
const bloomEnabled = ref(storedGraphics.bloom ?? true);
const reflections = ref<ReflectionQuality>(
  storedGraphics.reflections && Object.hasOwn(reflectionLabels, storedGraphics.reflections)
    ? storedGraphics.reflections : 'medium'
);
const graphicsOptions = ref({ ...DEFAULT_GRAPHICS_OPTIONS });
for (const key of Object.keys(DEFAULT_GRAPHICS_OPTIONS) as GraphicsOption[]) {
  const v = storedGraphics.options?.[key];
  if (typeof v === 'boolean') graphicsOptions.value[key] = v;
}
// The Surreal-Test toggle is retired: older saves that had it off show the surreal look too
if (SURREAL_ALWAYS_ON) graphicsOptions.value.surrealRedesign = true;
const oldMistMode = storedGraphics.mistMode;
if (oldMistMode === 'off' || oldMistMode === 'original' ||
    (oldMistMode === undefined && storedGraphics.mist === false)) {
  graphicsOptions.value.extendedMist = false;
}
watch([gridMode, bloomEnabled, graphicsOptions, reflections], () => {
  const data: StoredGraphics = {
    gridMode: gridMode.value,
    reflections: reflections.value,
    bloom: bloomEnabled.value,
    options: { ...graphicsOptions.value }
  };
  localStorage.setItem(GRAPHICS_KEY, JSON.stringify(data));
}, { deep: true });
const moodCycle = ref(false);
const canUndo = ref(false);
const canRedo = ref(false);
const AUDIO_PREFS_KEY = 'dreamcore_audio_prefs_v1';
const MAX_AUDIO_WATER_FRACTION = 0.45;
interface AudioPreferences {
  muted: boolean;
  musicVolume: number;
  sfxVolume: number;
  soundtrack: MusicStyle;
  wakingMode: WakingMode;
}
function loadAudioPreferences(): Partial<AudioPreferences> {
  try {
    return JSON.parse(localStorage.getItem(AUDIO_PREFS_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}
function storedVolume(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}
const storedAudio = loadAudioPreferences();
const isMuted = ref(storedAudio.muted === true);
const musicVolume = ref(storedVolume(storedAudio.musicVolume));
const sfxVolume = ref(storedVolume(storedAudio.sfxVolume));
// Start existing worlds with the new score once, keeping the old mixer levels.
const musicStyle = ref<MusicStyle>(storedAudio.soundtrack === 'original' || storedAudio.soundtrack === 'fold'
  ? storedAudio.soundtrack : DEFAULT_MUSIC_STYLE);
const wakingMode = ref<WakingMode>(storedAudio.wakingMode === 'beat' || storedAudio.wakingMode === 'auto'
  ? storedAudio.wakingMode : 'still');
watch([isMuted, musicVolume, sfxVolume, musicStyle, wakingMode], ([muted, musicVolume, sfxVolume, soundtrack, wakingMode]) => {
  const prefs: AudioPreferences = { muted, musicVolume, sfxVolume, soundtrack, wakingMode };
  try {
    localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(prefs));
  } catch { /* Audio stays usable when storage is unavailable. */ }
}, { flush: 'sync' });
const drawCalls = ref(0);
const dreamers = ref<{ residents: number; outside: number } | null>(null);
const dreamerInfo = ref<DreamerInfo | null>(null);
const walking = ref(false);
const eyeInfo = ref<{ name: string; activity: string } | null>(null);
const walkThirdPerson = ref(false);
const rideInfo = ref<{ label: string; riding: boolean; canLeave: boolean; status: string; wait: string } | null>(null);
const fps = ref<number | null>(null);
const toastMessage = ref('');

const hoverInfo = ref<HoverInfo>({
  visible: false,
  valid: false,
  label: '',
  hint: ''
});

const floatingTooltip = ref<FloatingTooltipState>({
  visible: false,
  x: 0,
  y: 0,
  title: '',
  subtitle: ''
});

function showToast(msg: string) {
  toastMessage.value = msg;
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMessage.value = '';
  }, 2200);
}

function syncHistoryFlags() {
  if (!worldState) return;
  canUndo.value = worldState.canUndo();
  canRedo.value = worldState.canRedo();
}

function beginEyes() {
  if (!sceneManager?.beginEyes()) showToast('Dieser Träumer ist gerade drinnen.');
}

function beginWalk() {
  if (!sceneManager?.beginWalk()) showToast('Hier gibt es keinen freien Platz zum Spazieren.');
}

function handleSelectTool(tool: ToolId | null) {
  activeTool.value = tool;
  sceneManager?.setActiveTool(tool);
  audioManager?.playAction('rotate');
}

function handleShopVariant(variant: ShopVariant) {
  shopVariant.value = variant;
  sceneManager?.setShopVariant(variant);
}

function handleDesign(type: string, design: string) {
  designChoices.value = { ...designChoices.value, [type]: design };
  localStorage.setItem(DESIGN_KEY, JSON.stringify(designChoices.value));
  sceneManager?.setDesign(type, design);
}

function handleRotate() {
  sceneManager?.rotatePreview();
}

function handleCamRotate(dir: 1 | -1) {
  sceneManager?.rotateCameraStep(dir);
}

function handleUndo() {
  if (worldState?.undo()) {
    audioManager?.playAction('rotate');
    syncHistoryFlags();
  }
}

function handleRedo() {
  if (worldState?.redo()) {
    audioManager?.playAction('rotate');
    syncHistoryFlags();
  }
}

function handleReset() {
  worldState?.resetToStarter();
  audioManager?.playAction('canal');
  syncHistoryFlags();
  showToast('Karte zurückgesetzt');
}

function openWorlds() {
  if (!worldState) return;
  activePreset.value = worldState.getPreset();
  savedPresets.value = WORLD_PRESETS.filter(preset => worldState?.hasWorld(preset.id)).map(preset => preset.id);
  importMessage.value = '';
  replacePreset.value = null;
  replaceGenerated.value = false;
  generatorOpen.value = false;
  pendingImport = null;
  worldsDialog.value?.showModal();
}

function chooseWorld(preset: WorldPresetId) {
  if (preset === 'custom' && !worldState?.hasWorld(preset)) {
    generatorOpen.value = true;
    return;
  }
  worldState?.switchPreset(preset);
  worldsDialog.value?.close();
}

function generateWorld() {
  if (!worldState) return;
  if (worldState.hasWorld('custom') && !replaceGenerated.value) {
    replaceGenerated.value = true;
    return;
  }
  worldState.createGeneratedWorld(generatorSettings.value);
  worldsDialog.value?.close();
  showToast('Eigene Karte erstellt');
}

function exportWorld() {
  if (!worldState) return;
  const url = URL.createObjectURL(new Blob([worldState.exportWorld()], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `dreamcore-haven-${worldState.getPreset()}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function applyImport() {
  if (!pendingImport || !worldState) return;
  worldState.importWorld(pendingImport.preset, pendingImport.world);
  pendingImport = null;
  replacePreset.value = null;
  worldsDialog.value?.close();
  showToast('Spielstand importiert');
}

async function handleWorldFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !worldState) return;
  importMessage.value = '';
  replacePreset.value = null;
  pendingImport = null;
  try {
    const text = file.size <= 5_000_000 ? await file.text() : '';
    if (!worldsDialog.value?.open) return;
    pendingImport = worldState.readImport(text);
  } catch { /* the error is displayed below */ }
  if (!pendingImport) {
    importMessage.value = 'Diese Datei enthält keinen gültigen Dreamcore-Spielstand.';
    return;
  }
  if (worldState.hasWorld(pendingImport.preset)) {
    replacePreset.value = pendingImport.preset;
  } else {
    applyImport();
  }
}

function handleScreenshot() {
  if (!sceneManager) return;
  const dataUrl = sceneManager.captureScreenshot();
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `dreamcore-haven-${Date.now()}.png`;
  a.click();
  audioManager?.playAction('upgrade');
  showToast('Screenshot gespeichert');
}

function handleToggleMute() {
  if (!audioManager) return;
  isMuted.value = audioManager.toggleMute();
}

function handleMusicStyle(style: MusicStyle) {
  musicStyle.value = style;
  audioManager?.setMusicStyle(style);
}

function handleWakingMode(mode: WakingMode) {
  wakingMode.value = mode;
  audioManager?.setWakingMode(mode);
}

function handleMusicVolume(value: number) {
  musicVolume.value = value;
  audioManager?.setMusicVolume(value);
}

function handleSfxVolume(value: number) {
  sfxVolume.value = value;
  audioManager?.setSfxVolume(value);
}

function syncAudioEnvironment() {
  if (!audioManager || !worldState) return;
  const { waterMask, buildings } = worldState.getData();
  const water = waterMask.reduce<number>((total, cell) => total + Number(cell > 0), 0);
  audioManager.setWaterAmount(Math.min(water / waterMask.length, MAX_AUDIO_WATER_FRACTION));
  audioManager.setSanctuaryPresent(buildings.some(({ type }) => type === 'oculus_sanctuary'));
}

function handleUpdateTime(val: number) {
  timeOfDay.value = val;
  worldState?.setAtmosphere({ timeOfDay: val });
}

function handleUpdateWind(val: number) {
  windStrength.value = val;
  worldState?.setAtmosphere({ windStrength: val });
}

function handleGridMode(mode: GridMode) {
  gridMode.value = mode;
  sceneManager?.setGridMode(mode);
}

// "Traumzeit läuft": the day turns like the earth's, morning → night → dawn → morning.
const MOOD_SWEEP_SECONDS = 360;
let cycleFrame: number | null = null;
let cycleLast = 0;
let cyclePushed = 0;

function cycleStep(now: number) {
  const dt = Math.min(0.1, (now - cycleLast) / 1000);
  cycleLast = now;
  let t = timeOfDay.value + dt / MOOD_SWEEP_SECONDS;
  if (t >= MOOD_CYCLE_END) {
    // A new day: the moon moves on to its next phase
    t -= MOOD_CYCLE_END;
    const day = worldState?.getData().atmosphere.lunarDay ?? 0;
    worldState?.setAtmosphere({ lunarDay: Math.floor(day) + 1 }, false);
  }
  timeOfDay.value = t;
  if (now - cyclePushed > 66) {
    cyclePushed = now;
    worldState?.setAtmosphere({ timeOfDay: t }, false);
  }
  cycleFrame = requestAnimationFrame(cycleStep);
}

function handleUpdateMoodCycle(val: boolean) {
  moodCycle.value = val;
  audioManager?.playAction('rotate');
  if (val && cycleFrame === null) {
    cycleLast = performance.now();
    cycleFrame = requestAnimationFrame(cycleStep);
  } else if (!val && cycleFrame !== null) {
    cancelAnimationFrame(cycleFrame);
    cycleFrame = null;
    worldState?.setAtmosphere({ timeOfDay: timeOfDay.value });
  }
}

function handleUpdateBloom(val: boolean) {
  bloomEnabled.value = val;
  sceneManager?.setBloomEnabled(val);
  audioManager?.playAction('rotate');
}

function handleReflections(quality: ReflectionQuality) {
  reflections.value = quality;
  sceneManager?.setReflectionQuality(quality);
}

function handleGraphicsOption(option: GraphicsOption, enabled: boolean) {
  graphicsOptions.value[option] = enabled;
  sceneManager?.setGraphicsOption(option, enabled);
}

function startAudio() {
  audioManager?.start();
}

onMounted(() => {
  if (!canvasContainer.value) return;

  audioManager = new AudioManager((layer) => {
    if (layer === 'beat') {
      handleWakingMode('still');
      showToast('Beat konnte nicht geladen werden. Die ruhige Fassung läuft weiter.');
    } else {
      handleMusicStyle('original');
      showToast('Musik konnte nicht geladen werden. Klassisch ist aktiv.');
    }
  });
  audioManager.setMuted(isMuted.value);
  audioManager.setMusicVolume(musicVolume.value);
  audioManager.setMusicStyle(musicStyle.value);
  audioManager.setWakingMode(wakingMode.value);
  audioManager.setSfxVolume(sfxVolume.value);
  worldState = new WorldStateManager();
  const atmo = worldState.getData().atmosphere;
  activePreset.value = worldState.getPreset();
  if (worldState.getData().generator) generatorSettings.value = { ...worldState.getData().generator! };
  timeOfDay.value = atmo.timeOfDay;
  windStrength.value = atmo.windStrength;
  audioManager.setMood(moodProgress(atmo.timeOfDay));
  syncAudioEnvironment();
  syncHistoryFlags();

  sceneManager = new SceneManager(canvasContainer.value, worldState, {
    onHoverChange(info) {
      hoverInfo.value = info;
      if (sceneManager) {
        activeTool.value = sceneManager.getActiveTool();
      }
    },
    onFloatingTooltip(tooltip) {
      floatingTooltip.value = tooltip;
    },
    onPerfStats(stats) {
      drawCalls.value = stats.calls;
      dreamers.value = stats.dreamers ?? null;
      fps.value = stats.fps;
    },
    onActionSound(kind, details) {
      audioManager?.playAction(kind, details);
    },
    onVendingProximity(level, pan) {
      audioManager?.setVendingProximity(level, pan);
    },
    onRailSound(cue, level, pan) {
      audioManager?.playRail(cue, level, pan);
    },
    onDreamerInfo(info) {
      dreamerInfo.value = info;
    },
    onWalkingChange(active) {
      walking.value = active;
    },
    onPrismaChange(state) {
      prisma.value = state;
    },
    onEyeInfo(info) {
      eyeInfo.value = info;
    },
    onWalkViewChange(third) {
      walkThirdPerson.value = third;
    },
    onRideInfo(info) {
      rideInfo.value = info;
    },
    onNotice(text) {
      showToast(text);
    }
  });

  for (const [type, design] of Object.entries(designChoices.value)) sceneManager.setDesign(type, design);
  // Restore the remembered graphics settings
  sceneManager.setGridMode(gridMode.value);
  sceneManager.setBloomEnabled(bloomEnabled.value);
  sceneManager.setReflectionQuality(reflections.value);
  for (const [key, enabled] of Object.entries(graphicsOptions.value) as [GraphicsOption, boolean][]) {
    sceneManager.setGraphicsOption(key, enabled);
  }

  unsubscribeWorld = worldState.subscribe((event) => {
    if (event.atmosphereChanged && worldState) {
      timeOfDay.value = worldState.getData().atmosphere.timeOfDay;
      windStrength.value = worldState.getData().atmosphere.windStrength;
      audioManager?.setMood(moodProgress(timeOfDay.value));
    }
    if (event.worldChanged && worldState) {
      activePreset.value = worldState.getPreset();
      const settings = worldState.getData().generator;
      if (settings) generatorSettings.value = { ...settings };
    }
    if (event.terrainChanged || event.buildingsChanged) syncAudioEnvironment();
    syncHistoryFlags();
  });
  window.addEventListener('pointerup', startAudio);
  window.addEventListener('keydown', startAudio);
});

onBeforeUnmount(() => {
  window.removeEventListener('pointerup', startAudio);
  window.removeEventListener('keydown', startAudio);
  if (toastTimer !== null) clearTimeout(toastTimer);
  if (cycleFrame !== null) cancelAnimationFrame(cycleFrame);
  unsubscribeWorld?.();
  sceneManager?.dispose();
  audioManager?.dispose();
  sceneManager = null;
  audioManager = null;
  worldState = null;
});
</script>

<template>
  <div class="viewport-root">
    <div ref="canvasContainer" class="canvas-host"></div>

    <transition name="fade-up">
      <div v-if="toastMessage" class="hud-toast">
        {{ toastMessage }}
      </div>
    </transition>

    <WalkOverlay v-if="walking"
      :eye="eyeInfo"
      :ride="rideInfo"
      :third-person="walkThirdPerson"
      @view="sceneManager?.toggleThirdPerson()"
      @ride="sceneManager?.toggleRide()"
      @exit="sceneManager?.endWalk()"
      @free="sceneManager?.releaseEyes()"
      @look="(dx, dy) => sceneManager?.lookAround(dx, dy)"
      @move="(right, forward) => sceneManager?.walkInput(right, forward)"
      @jump="sceneManager?.walkJump()"
    >
      <PrismaPanel v-if="prisma" v-model:open="prismaOpen" :state="prisma" standalone
        @control="sceneManager?.controlPrisma($event)" />
    </WalkOverlay>
    <HudOverlay
      v-show="!walking"
      @walk="beginWalk"
      :active-tool="activeTool"
      :shop-variant="shopVariant"
      :design-choices="designChoices"
      :time-of-day="timeOfDay"
      :wind-strength="windStrength"
      :grid-mode="gridMode"
      :bloom-enabled="bloomEnabled"
      :reflections="reflections"
      :graphics-options="graphicsOptions"
      :mood-cycle="moodCycle"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :is-muted="isMuted"
      :music-volume="musicVolume"
      :music-style="musicStyle"
      :waking-mode="wakingMode"
      :sfx-volume="sfxVolume"
      :draw-calls="drawCalls"
      :dreamers="dreamers"
      :dreamer-info="dreamerInfo"
      :fps="fps"
      :hover-info="hoverInfo"
      :floating-tooltip="floatingTooltip"
      @select-tool="handleSelectTool"
      @update-shop-variant="handleShopVariant"
      @update-design="handleDesign"
      @rotate="handleRotate"
      @cam-rotate="handleCamRotate"
      @undo="handleUndo"
      @redo="handleRedo"
      @reset="handleReset"
      @open-worlds="openWorlds"
      @screenshot="handleScreenshot"
      @toggle-mute="handleToggleMute"
      @update-music-volume="handleMusicVolume"
      @update-music-style="handleMusicStyle"
      @update-waking-mode="handleWakingMode"
      @update-sfx-volume="handleSfxVolume"
      @update-time="handleUpdateTime"
      @update-wind="handleUpdateWind"
      @update-grid-mode="handleGridMode"
      @update-bloom="handleUpdateBloom"
      @update-reflections="handleReflections"
      @update-graphics="handleGraphicsOption"
      @update-mood-cycle="handleUpdateMoodCycle"
      @dreamer-follow="(on: boolean) => sceneManager?.setDreamerFollow(on)"
      @dreamer-close="sceneManager?.clearDreamerSelection()"
      @dreamer-eyes="beginEyes"
    >
      <PrismaPanel v-if="prisma && !walking" v-model:open="prismaOpen" :state="prisma"
        @control="sceneManager?.controlPrisma($event)" />
    </HudOverlay>
    <dialog ref="worldsDialog" class="world-picker" aria-labelledby="world-picker-title">
      <header class="world-picker-header">
        <h2 id="world-picker-title">Karten</h2>
        <button type="button" class="world-menu-btn" @click="worldsDialog?.close()">Schließen</button>
      </header>
      <div class="world-cards">
        <button v-for="preset in WORLD_PRESETS" :key="preset.id" type="button" class="world-card"
          :class="{ 'is-current': preset.id === activePreset }" @click="chooseWorld(preset.id)">
          <WorldMapPreview :preset="preset.id" :settings="generatorSettings" />
          <strong>{{ preset.name }}</strong>
          <span>{{ preset.description }}</span>
          <small>{{ preset.id === activePreset ? 'Aktuelle Karte' : savedPresets.includes(preset.id) ? 'Weiterspielen' : 'Neue Welt' }}</small>
        </button>
      </div>
      <footer class="world-picker-footer">
        <button type="button" class="world-menu-btn" :aria-expanded="generatorOpen" @click="generatorOpen = !generatorOpen">Kartengenerator</button>
        <button type="button" class="world-menu-btn" @click="exportWorld">Spielstand exportieren</button>
        <button type="button" class="world-menu-btn" @click="importFile?.click()">Spielstand importieren</button>
        <input ref="importFile" type="file" accept=".json,application/json" hidden @change="handleWorldFile" />
      </footer>
      <form v-if="generatorOpen" class="world-generator" @submit.prevent="generateWorld" @input="replaceGenerated = false">
        <label>Wasseranteil <output>{{ generatorSettings.water }} %</output>
          <input v-model.number="generatorSettings.water" type="range" min="0" max="70" />
        </label>
        <label>Hügeligkeit <output>{{ generatorSettings.hills }} %</output>
          <input v-model.number="generatorSettings.hills" type="range" min="0" max="100" />
        </label>
        <label>Seed
          <input v-model.number="generatorSettings.seed" type="number" min="0" max="2147483647" step="1" required />
        </label>
        <button type="button" class="world-menu-btn" @click="generatorSettings.seed = Math.floor(Math.random() * 2147483648); replaceGenerated = false">Zufälliger Seed</button>
        <p v-if="replaceGenerated" class="world-import-status" role="status">Die neue Karte ersetzt deine bisherige eigene Karte.</p>
        <button type="submit" class="world-menu-btn">{{ replaceGenerated ? 'Eigene Karte ersetzen' : 'Welt erzeugen' }}</button>
      </form>
      <p v-if="importMessage" class="world-import-status" role="alert">{{ importMessage }}</p>
      <div v-if="replacePreset" class="world-import-status" role="status">
        <p>{{ WORLD_PRESETS.find(preset => preset.id === replacePreset)?.name }} hat hier bereits einen Spielstand. Der Import ersetzt ihn.</p>
        <button type="button" class="world-menu-btn" @click="applyImport">Spielstand ersetzen</button>
        <button type="button" class="world-menu-btn" @click="replacePreset = null">Abbrechen</button>
      </div>
    </dialog>
  </div>
</template>

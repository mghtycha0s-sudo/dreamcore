<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { ToolId, WorldStateManager } from './state/worldState';
import { DEFAULT_GRAPHICS_OPTIONS, type GraphicsOption, type GridMode, HoverInfo, SceneManager } from './engine/SceneManager';
import { AudioManager } from './engine/AudioManager';
import type { DreamerInfo } from './engine/Dreamers';
import { DEFAULT_SHOP_VARIANT, type ShopVariant } from './engine/shopVariants';
import HudOverlay, { FloatingTooltipState } from './components/HudOverlay.vue';

const canvasContainer = ref<HTMLElement | null>(null);

// Strictly non-reactive engine references (NEVER put Three.js or Audio nodes inside Vue refs!)
let worldState: WorldStateManager | null = null;
let sceneManager: SceneManager | null = null;
let audioManager: AudioManager | null = null;
let unsubscribeWorld: (() => void) | null = null;
let toastTimer: number | null = null;

const activeTool = ref<ToolId | null>(null);
const shopVariant = ref<ShopVariant>(DEFAULT_SHOP_VARIANT);
const timeOfDay = ref(0.5);
const windStrength = ref(0.4);
// Graphics settings are remembered per browser
const GRAPHICS_KEY = 'dreamcore_graphics_v1';
interface StoredGraphics {
  gridMode?: GridMode;
  bloom?: boolean;
  mist?: boolean;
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
const graphicsOptions = ref({ ...DEFAULT_GRAPHICS_OPTIONS });
for (const key of Object.keys(DEFAULT_GRAPHICS_OPTIONS) as GraphicsOption[]) {
  const v = storedGraphics.options?.[key];
  if (typeof v === 'boolean') graphicsOptions.value[key] = v;
}
const mistEnabled = ref(storedGraphics.mist ?? false);
watch([gridMode, bloomEnabled, mistEnabled, graphicsOptions], () => {
  const data: StoredGraphics = {
    gridMode: gridMode.value,
    bloom: bloomEnabled.value,
    mist: mistEnabled.value,
    options: { ...graphicsOptions.value }
  };
  localStorage.setItem(GRAPHICS_KEY, JSON.stringify(data));
}, { deep: true });
const moodCycle = ref(false);
const canUndo = ref(false);
const canRedo = ref(false);
const isMuted = ref(false);
const drawCalls = ref(0);
const dreamers = ref<{ residents: number; outside: number } | null>(null);
const dreamerInfo = ref<DreamerInfo | null>(null);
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

function handleSelectTool(tool: ToolId | null) {
  activeTool.value = tool;
  sceneManager?.setActiveTool(tool);
  audioManager?.playAction('rotate');
}

function handleShopVariant(variant: ShopVariant) {
  shopVariant.value = variant;
  sceneManager?.setShopVariant(variant);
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
  showToast('Traum-Diorama wiederhergestellt');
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

function handleUpdateMist(val: boolean) {
  mistEnabled.value = val;
  sceneManager?.setMistEnabled(val);
  audioManager?.playAction('rotate');
}

// "Traumzeit läuft": the mood drifts morning → night and back by itself.
const MOOD_SWEEP_SECONDS = 360;
let cycleFrame: number | null = null;
let cycleDir = 1;
let cycleLast = 0;
let cyclePushed = 0;

function cycleStep(now: number) {
  const dt = Math.min(0.1, (now - cycleLast) / 1000);
  cycleLast = now;
  let t = timeOfDay.value + cycleDir * dt / MOOD_SWEEP_SECONDS;
  if (t >= 1) { t = 1; cycleDir = -1; }
  if (t <= 0) { t = 0; cycleDir = 1; }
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

function handleGraphicsOption(option: GraphicsOption, enabled: boolean) {
  graphicsOptions.value[option] = enabled;
  sceneManager?.setGraphicsOption(option, enabled);
}

function startAudio() {
  audioManager?.start();
}

onMounted(() => {
  if (!canvasContainer.value) return;

  audioManager = new AudioManager();
  worldState = new WorldStateManager();
  const atmo = worldState.getData().atmosphere;
  timeOfDay.value = atmo.timeOfDay;
  windStrength.value = atmo.windStrength;
  audioManager.setMood(atmo.timeOfDay);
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
    onDreamerInfo(info) {
      dreamerInfo.value = info;
    }
  });

  // Restore the remembered graphics settings
  sceneManager.setGridMode(gridMode.value);
  sceneManager.setBloomEnabled(bloomEnabled.value);
  sceneManager.setMistEnabled(mistEnabled.value);
  for (const [key, enabled] of Object.entries(graphicsOptions.value) as [GraphicsOption, boolean][]) {
    sceneManager.setGraphicsOption(key, enabled);
  }

  unsubscribeWorld = worldState.subscribe((event) => {
    if (event.atmosphereChanged && worldState) {
      timeOfDay.value = worldState.getData().atmosphere.timeOfDay;
      audioManager?.setMood(timeOfDay.value);
    }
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

    <HudOverlay
      :active-tool="activeTool"
      :shop-variant="shopVariant"
      :time-of-day="timeOfDay"
      :wind-strength="windStrength"
      :grid-mode="gridMode"
      :bloom-enabled="bloomEnabled"
      :graphics-options="graphicsOptions"
      :mist-enabled="mistEnabled"
      :mood-cycle="moodCycle"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :is-muted="isMuted"
      :draw-calls="drawCalls"
      :dreamers="dreamers"
      :dreamer-info="dreamerInfo"
      :fps="fps"
      :hover-info="hoverInfo"
      :floating-tooltip="floatingTooltip"
      @select-tool="handleSelectTool"
      @update-shop-variant="handleShopVariant"
      @rotate="handleRotate"
      @cam-rotate="handleCamRotate"
      @undo="handleUndo"
      @redo="handleRedo"
      @reset="handleReset"
      @screenshot="handleScreenshot"
      @toggle-mute="handleToggleMute"
      @update-time="handleUpdateTime"
      @update-wind="handleUpdateWind"
      @update-grid-mode="handleGridMode"
      @update-bloom="handleUpdateBloom"
      @update-graphics="handleGraphicsOption"
      @update-mist="handleUpdateMist"
      @update-mood-cycle="handleUpdateMoodCycle"
      @dreamer-follow="(on: boolean) => sceneManager?.setDreamerFollow(on)"
      @dreamer-close="sceneManager?.clearDreamerSelection()"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { ToolId, WorldStateManager } from './state/worldState';
import { type GridMode, HoverInfo, SceneManager } from './engine/SceneManager';
import { AudioManager } from './engine/AudioManager';
import HudOverlay, { FloatingTooltipState } from './components/HudOverlay.vue';

const canvasContainer = ref<HTMLElement | null>(null);

// Strictly non-reactive engine references (NEVER put Three.js or Audio nodes inside Vue refs!)
let worldState: WorldStateManager | null = null;
let sceneManager: SceneManager | null = null;
let audioManager: AudioManager | null = null;
let unsubscribeWorld: (() => void) | null = null;
let toastTimer: number | null = null;

const activeTool = ref<ToolId | null>(null);
const timeOfDay = ref(0.25);
const windStrength = ref(0.45);
const gridMode = ref<GridMode>('auto');
const retroEnabled = ref(false);
const pixelSize = ref(2);
const nightBloomEnabled = ref(true);
const canUndo = ref(false);
const canRedo = ref(false);
const isMuted = ref(false);
const drawCalls = ref(0);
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
  audioManager?.playRotate();
}

function handleRotate() {
  sceneManager?.rotatePreview();
}

function handleCamRotate(dir: 1 | -1) {
  sceneManager?.rotateCameraStep(dir);
}

function handleUndo() {
  if (worldState?.undo()) {
    audioManager?.playRotate();
    syncHistoryFlags();
  }
}

function handleRedo() {
  if (worldState?.redo()) {
    audioManager?.playRotate();
    syncHistoryFlags();
  }
}

function handleReset() {
  worldState?.resetToStarter();
  audioManager?.playCanal();
  syncHistoryFlags();
  showToast('Start-Oase am Nil wiederhergestellt');
}

function handleScreenshot() {
  if (!sceneManager) return;
  const dataUrl = sceneManager.captureScreenshot();
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `nile-haven-${Date.now()}.png`;
  a.click();
  audioManager?.playUpgrade();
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

function handleUpdateRetro(val: boolean) {
  retroEnabled.value = val;
  sceneManager?.setRetroEnabled(val);
  audioManager?.playRotate();
}

function handleUpdatePixelSize(val: number) {
  pixelSize.value = val;
  sceneManager?.setPixelSize(val);
}

function handleUpdateNightBloom(val: boolean) {
  nightBloomEnabled.value = val;
  sceneManager?.setNightBloomEnabled(val);
  audioManager?.playRotate();
}

onMounted(() => {
  if (!canvasContainer.value) return;

  audioManager = new AudioManager();
  worldState = new WorldStateManager();
  const atmo = worldState.getData().atmosphere;
  timeOfDay.value = atmo.timeOfDay;
  windStrength.value = atmo.windStrength;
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
      fps.value = stats.fps;
    },
    onActionSound(kind) {
      if (!audioManager) return;
      switch (kind) {
        case 'build':
          audioManager.playBuild();
          break;
        case 'upgrade':
          audioManager.playUpgrade();
          break;
        case 'canal':
          audioManager.playCanal();
          break;
        case 'demolish':
          audioManager.playDemolish();
          break;
        case 'rotate':
          audioManager.playRotate();
          break;
        case 'invalid':
          audioManager.playInvalid();
          break;
      }
    }
  });

  unsubscribeWorld = worldState.subscribe(() => {
    syncHistoryFlags();
  });
});

onBeforeUnmount(() => {
  if (toastTimer !== null) clearTimeout(toastTimer);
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
      :time-of-day="timeOfDay"
      :wind-strength="windStrength"
      :grid-mode="gridMode"
      :retro-enabled="retroEnabled"
      :pixel-size="pixelSize"
      :night-bloom-enabled="nightBloomEnabled"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :is-muted="isMuted"
      :draw-calls="drawCalls"
      :fps="fps"
      :hover-info="hoverInfo"
      :floating-tooltip="floatingTooltip"
      @select-tool="handleSelectTool"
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
      @update-retro="handleUpdateRetro"
      @update-pixel-size="handleUpdatePixelSize"
      @update-night-bloom="handleUpdateNightBloom"
    />
  </div>
</template>

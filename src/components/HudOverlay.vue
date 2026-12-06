<script setup lang="ts">
import { computed } from 'vue';
import {
  BuildingCategory,
  PlacementRule,
  getAllBuildingDefinitions
} from '../engine/buildingRegistry';
import type { GridMode, HoverInfo } from '../engine/SceneManager';
import type { ToolId } from '../state/worldState';

export interface BuildingUiMeta {
  id: string;
  label: string;
  description: string;
  iconSvg: string;
  category: BuildingCategory;
  footprintText: string;
  placementBadge: string;
  maxLevel: number;
}

export interface FloatingTooltipState {
  visible: boolean;
  x: number;
  y: number;
  title: string;
  subtitle: string;
}

const props = defineProps<{
  activeTool: ToolId | null;
  timeOfDay: number;
  windStrength: number;
  retroEnabled: boolean;
  gridMode: GridMode;
  pixelSize: number;
  nightBloomEnabled: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isMuted: boolean;
  drawCalls?: number;
  fps: number | null;
  hoverInfo: HoverInfo;
  floatingTooltip?: FloatingTooltipState;
}>();

const emit = defineEmits<{
  (e: 'select-tool', tool: ToolId | null): void;
  (e: 'rotate'): void;
  (e: 'cam-rotate', dir: 1 | -1): void;
  (e: 'undo'): void;
  (e: 'redo'): void;
  (e: 'reset'): void;
  (e: 'screenshot'): void;
  (e: 'toggle-mute'): void;
  (e: 'update-time', val: number): void;
  (e: 'update-wind', val: number): void;
  (e: 'update-grid-mode', mode: GridMode): void;
  (e: 'update-retro', val: boolean): void;
  (e: 'update-pixel-size', val: number): void;
  (e: 'update-night-bloom', val: boolean): void;
}>();

const gridModes = { auto: 'Auto', on: 'An', off: 'Aus' } as const;

const ruleLabels: Record<PlacementRule, string> = {
  land: 'Land',
  water: 'Wasser',
  shore: 'Ufer'
};

// Pure plain-object UI projection from BUILDING_REGISTRY (no Three.js instances!)
const registryItems = computed<BuildingUiMeta[]>(() =>
  getAllBuildingDefinitions().map((d) => ({
    id: d.id,
    label: d.label,
    description: d.description,
    iconSvg: d.iconSvg,
    category: d.category,
    footprintText: `${d.footprint.w}×${d.footprint.d}`,
    placementBadge: ruleLabels[d.placementRule],
    maxLevel: d.maxLevel
  }))
);

const timeLabel = computed(() => {
  const t = props.timeOfDay;
  if (t < 0.12 || t >= 0.85) return 'Sternennacht';
  if (t < 0.21) return 'Morgenrot';
  if (t < 0.34) return 'Goldene Stunde';
  if (t < 0.66) return 'Mittagssonne';
  return 'Goldene Abendstunde';
});

function selectOrToggle(id: ToolId) {
  if (props.activeTool === id) {
    emit('select-tool', null);
  } else {
    emit('select-tool', id);
  }
}
</script>

<template>
  <div class="hud-layer">
    <!-- Floating 3D Selection / Drag-to-Move Tooltip -->
    <div
      v-if="floatingTooltip && floatingTooltip.visible"
      class="floating-world-tooltip"
      :style="{
        left: `${floatingTooltip.x}px`,
        top: `${floatingTooltip.y}px`
      }"
    >
      <strong>{{ floatingTooltip.title }}</strong>
      <span class="tt-sep">|</span>
      <span>{{ floatingTooltip.subtitle }}</span>
    </div>

    <!-- Top Left Brand & Action Bar -->
    <div class="hud-top-left">
      <div class="brand-card">
        <h1>NILE HAVEN</h1>
        <p>Isometrisches Pixel-Diorama am Nil</p>
      </div>

      <div class="utility-bar">
        <button
          class="icon-btn"
          :class="{ 'is-selected': activeTool === null }"
          title="Auswahl- & Verschiebe-Modus (Esc)"
          @click="emit('select-tool', null)"
        >
          <svg viewBox="0 0 24 24" width="17" height="17">
            <path
              d="M5 3l14 8-6.5 1.8L9.5 19 5 3z"
              stroke="currentColor"
              stroke-width="1.8"
              fill="none"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button
          class="icon-btn"
          :disabled="!canUndo"
          title="Rückgängig"
          @click="emit('undo')"
        >
          <svg viewBox="0 0 24 24" width="17" height="17">
            <path
              d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"
              stroke="currentColor"
              stroke-width="1.9"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button
          class="icon-btn"
          :disabled="!canRedo"
          title="Wiederholen"
          @click="emit('redo')"
        >
          <svg viewBox="0 0 24 24" width="17" height="17">
            <path
              d="M15 14l5-5-5-5m5 5H9.5a5.5 5.5 0 0 0 0 11H13"
              stroke="currentColor"
              stroke-width="1.9"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button class="icon-btn" title="Bauwerk drehen (R / Rechtsklick)" @click="emit('rotate')">
          <svg viewBox="0 0 24 24" width="17" height="17">
            <path
              d="M20 11a8 8 0 1 0-2.3 5.6M20 6v5h-5"
              stroke="currentColor"
              stroke-width="1.9"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button class="icon-btn" title="Kamera -90° drehen (Q)" @click="emit('cam-rotate', -1)">
          <span class="key-glyph">Q</span>
        </button>
        <button class="icon-btn" title="Kamera +90° drehen (E)" @click="emit('cam-rotate', 1)">
          <span class="key-glyph">E</span>
        </button>
        <button
          class="icon-btn"
          :title="isMuted ? 'Audio aktivieren' : 'Audio stummschalten'"
          @click="emit('toggle-mute')"
        >
          <svg v-if="!isMuted" viewBox="0 0 24 24" width="17" height="17">
            <path
              d="M11 5L6 9H3v6h3l5 4V5zm4.5 3.5a5 5 0 0 1 0 7m2.8-9.8a9 9 0 0 1 0 12.6"
              stroke="currentColor"
              stroke-width="1.8"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <svg v-else viewBox="0 0 24 24" width="17" height="17">
            <path
              d="M11 5L6 9H3v6h3l5 4V5zm5 4l5 6m0-6l-5 6"
              stroke="currentColor"
              stroke-width="1.8"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button class="icon-btn" title="Postkarten-Screenshot speichern" @click="emit('screenshot')">
          <svg viewBox="0 0 24 24" width="17" height="17">
            <path
              d="M4 8h3l2-2h6l2 2h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zm8 8a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z"
              stroke="currentColor"
              stroke-width="1.8"
              fill="none"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button class="icon-btn danger-hover" title="Oase zurücksetzen" @click="emit('reset')">
          <svg viewBox="0 0 24 24" width="17" height="17">
            <path
              d="M4 12a8 8 0 0 1 13.7-5.6L20 9m0-5v5h-5M20 12a8 8 0 0 1-13.7 5.6L4 15m0 5v-5h5"
              stroke="currentColor"
              stroke-width="1.8"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>
    </div>

    <!-- Top Right Compact Atmosphere & Retro Pipeline Panel -->
    <div class="atmo-panel">
      <div class="atmo-header">
        <span class="panel-section-label">Atmosphäre & Grafik</span>
        <span class="atmo-badge">{{ timeLabel }}</span>
      </div>

      <label class="slider-row">
        <span>Tageszeit</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.005"
          :value="timeOfDay"
          @input="emit('update-time', parseFloat(($event.target as HTMLInputElement).value))"
        />
      </label>

      <label class="slider-row">
        <span>Nilbrise</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          :value="windStrength"
          @input="emit('update-wind', parseFloat(($event.target as HTMLInputElement).value))"
        />
      </label>

      <div class="panel-divider"></div>

      <div class="toggle-row">
        <span id="grid-label">Bauraster</span>
        <div class="grid-options" role="group" aria-labelledby="grid-label">
          <button v-for="(label, mode) in gridModes" :key="mode" type="button"
            class="pill-toggle" :class="{ on: gridMode === mode }" :aria-pressed="gridMode === mode"
            @click="emit('update-grid-mode', mode)">{{ label }}</button>
        </div>
      </div>

      <div class="toggle-row">
        <span>Retro-Pixel-Stil</span>
        <button
          type="button"
          class="pill-toggle"
          :class="{ on: retroEnabled }"
          @click="emit('update-retro', !retroEnabled)"
        >
          {{ retroEnabled ? 'An (1× PR)' : 'Aus' }}
        </button>
      </div>

      <label class="slider-row" :class="{ dimmed: !retroEnabled }">
        <span>Pixelgröße ({{ pixelSize }}px)</span>
        <input
          type="range"
          min="1"
          max="4"
          step="1"
          :disabled="!retroEnabled"
          :value="pixelSize"
          @input="emit('update-pixel-size', parseInt(($event.target as HTMLInputElement).value, 10))"
        />
      </label>

      <div class="toggle-row">
        <span>Nacht-Bloom</span>
        <button
          type="button"
          class="pill-toggle"
          :class="{ on: nightBloomEnabled }"
          @click="emit('update-night-bloom', !nightBloomEnabled)"
        >
          {{ nightBloomEnabled ? 'Auto' : 'Aus' }}
        </button>
      </div>

      <div class="perf-meta-row">
        <span>FPS</span>
        <strong>{{ fps ?? '–' }}</strong>
      </div>
      <div v-if="drawCalls !== undefined && drawCalls > 0" class="perf-meta-row">
        <span>Draw-Calls (inkl. Outline-Pass)</span>
        <strong>{{ drawCalls }}</strong>
      </div>
    </div>

    <!-- Bottom Dynamic Registry Toolbar + Hover Status Pill -->
    <div class="hud-bottom-dock">
      <transition name="fade-up">
        <div
          v-if="hoverInfo.visible"
          class="status-pill"
          :class="{
            'is-valid': hoverInfo.valid && !hoverInfo.isUpgrade,
            'is-upgrade': hoverInfo.isUpgrade,
            'is-invalid': !hoverInfo.valid
          }"
        >
          <strong>{{ hoverInfo.label }}</strong>
          <span class="sep">·</span>
          <span>{{ hoverInfo.hint }}</span>
        </div>
      </transition>

      <div class="toolbar-glass">
        <!-- Special Terrain & Demolish Tools -->
        <button
          class="tool-card special-water"
          :class="{ active: activeTool === 'dig_canal' }"
          title="Bewässerungskanal in den Wüstensand graben"
          @click="selectOrToggle('dig_canal')"
        >
          <span class="tool-badge">Wasser</span>
          <svg viewBox="0 0 24 24" class="tool-icon">
            <path
              d="M3 15c2.5-2 5-2 7.5 0s5 2 7.5 0 2.5-1.5 3-1M3 19c2.5-2 5-2 7.5 0s5 2 7.5 0 2.5-1.5 3-1M13 4l4 4-6 6H7v-4l6-6z"
              stroke="currentColor"
              stroke-width="1.75"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span class="tool-label">Kanal graben</span>
        </button>

        <button
          class="tool-card special-demo"
          :class="{ active: activeTool === 'demolish' }"
          title="Bauwerk abtragen oder Kanal wieder mit Sand füllen"
          @click="selectOrToggle('demolish')"
        >
          <span class="tool-badge">Sand</span>
          <svg viewBox="0 0 24 24" class="tool-icon">
            <path
              d="M5 7h14M9 7V4h6v3m-7 3v7m4-7v7m4-7v7M6 7l1 13h10l1-13"
              stroke="currentColor"
              stroke-width="1.75"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span class="tool-label">Abriss</span>
        </button>

        <div class="toolbar-divider"></div>

        <!-- Dynamically generated from BUILDING_REGISTRY -->
        <button
          v-for="item in registryItems"
          :key="item.id"
          class="tool-card"
          :class="{ active: activeTool === item.id }"
          :title="item.description"
          @click="selectOrToggle(item.id)"
        >
          <span class="tool-badge">{{ item.placementBadge }} · {{ item.footprintText }}</span>
          <svg viewBox="0 0 24 24" class="tool-icon" v-html="item.iconSvg"></svg>
          <span class="tool-label">{{ item.label }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

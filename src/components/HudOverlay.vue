<script setup lang="ts">
import type { DreamerInfo } from '../engine/Dreamers';
import { computed, nextTick, ref, watch } from 'vue';
import {
  BuildingCategory,
  PlacementRule,
  getAllBuildingDefinitions
} from '../engine/buildingRegistry';
import type { GraphicsOption, GridMode, HoverInfo } from '../engine/SceneManager';
import type { ToolId } from '../state/worldState';
import { MOOD_PRESETS, describeMood } from '../engine/dreamMoods';
import { SHOP_TYPE, SHOP_VARIANTS, type ShopVariant } from '../engine/shopVariants';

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
  info?: string;
}

const props = defineProps<{
  activeTool: ToolId | null;
  shopVariant: ShopVariant;
  timeOfDay: number;
  windStrength: number;
  gridMode: GridMode;
  bloomEnabled: boolean;
  graphicsOptions: Record<GraphicsOption, boolean>;
  mistEnabled: boolean;
  moodCycle: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isMuted: boolean;
  drawCalls?: number;
  dreamers?: { residents: number; outside: number } | null;
  dreamerInfo?: DreamerInfo | null;
  fps: number | null;
  hoverInfo: HoverInfo;
  floatingTooltip?: FloatingTooltipState;
}>();

const emit = defineEmits<{
  (e: 'select-tool', tool: ToolId | null): void;
  (e: 'update-shop-variant', variant: ShopVariant): void;
  (e: 'rotate'): void;
  (e: 'cam-rotate', dir: 1 | -1): void;
  (e: 'undo'): void;
  (e: 'redo'): void;
  (e: 'reset'): void;
  (e: 'open-worlds'): void;
  (e: 'screenshot'): void;
  (e: 'toggle-mute'): void;
  (e: 'update-time', val: number): void;
  (e: 'update-wind', val: number): void;
  (e: 'update-grid-mode', mode: GridMode): void;
  (e: 'update-bloom', val: boolean): void;
  (e: 'update-graphics', option: GraphicsOption, enabled: boolean): void;
  (e: 'update-mist', enabled: boolean): void;
  (e: 'update-mood-cycle', val: boolean): void;
  (e: 'dreamer-follow', on: boolean): void;
  (e: 'dreamer-close'): void;
}>();

const gridModes = { auto: 'Auto', on: 'An', off: 'Aus' } as const;
const graphicsControls: { id: GraphicsOption; label: string; hint: string }[] = [
  { id: 'dayGlow', label: 'Tagesglühen', hint: 'Warmes, weiches Glühen auf hellen Flächen bei Tag' },
  { id: 'antialias', label: 'Kantenglättung', hint: 'Glättet gezackte Bildkanten mit FXAA' },
  { id: 'contactShadows', label: 'Kontaktschatten', hint: 'Weiche Schatten an Gebäudefüßen und in Ecken' },
  { id: 'vignette', label: 'Vignette', hint: 'Dunkelt die Bildränder sanft ab' },
  { id: 'dreamGrade', label: 'Traumfarben', hint: 'Schatten leicht violett, Lichter leicht rosé' },
  { id: 'lightRays', label: 'Lichtstrahlen', hint: 'Weiche Lichtbahnen aus Richtung der Stimmungs-Sonne' },
  { id: 'colorDrift', label: 'Farbdrift', hint: 'Fassaden, Pflaster und Schatten wechseln sanft ihren Farbton' },
  { id: 'prismLight', label: 'Prismenlicht', hint: 'Helle Flächen schimmern dezent in mehreren Farben' },
];

const ruleLabels: Record<PlacementRule, string> = {
  land: 'Land',
  water: 'Wasser',
  shore: 'Ufer',
  any: 'Überall'
};

// Pure plain-object UI projection from BUILDING_REGISTRY (no Three.js instances!)
const registryItems = computed<BuildingUiMeta[]>(() =>
  getAllBuildingDefinitions().filter((d) => !d.retired).map((d) => ({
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

const moodLabel = computed(() => describeMood(props.timeOfDay));

// Building dock: one category at a time, so the toolbar never needs to scroll.
const CATEGORY_TABS: { id: BuildingCategory; label: string }[] = [
  { id: 'city', label: 'Wohnen & Wege' },
  { id: 'decor', label: 'Dekorationen' },
  { id: 'nature', label: 'Natur' },
  { id: 'water', label: 'Wasser' },
  { id: 'park', label: 'Vergnügungspark' },
  { id: 'pool', label: 'Schwimmbad' }
];
const activeCategory = ref<BuildingCategory>('city');
// On narrow screens the tab row scrolls: keep the chosen tab in view
watch(activeCategory, () => nextTick(() => {
  const row = document.querySelector<HTMLElement>('.category-tabs');
  const tab = row?.querySelector<HTMLElement>('.category-tab.active');
  if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
  const offset = tab.getBoundingClientRect().left - row.getBoundingClientRect().left;
  row.scrollLeft += offset - (row.clientWidth - tab.offsetWidth) / 2;
}));

// Both panels fold away so the diorama keeps the screen; the choice is remembered.
function storedFlag(key: string, fallback: boolean): boolean {
  const v = localStorage.getItem(key);
  return v === null ? fallback : v === '1';
}
const atmoOpen = ref(storedFlag('dreamcore_hud_atmo_open', false));
const dockOpen = ref(storedFlag('dreamcore_hud_dock_open', true));
watch(atmoOpen, v => localStorage.setItem('dreamcore_hud_atmo_open', v ? '1' : '0'));
watch(dockOpen, v => localStorage.setItem('dreamcore_hud_dock_open', v ? '1' : '0'));
function pickCategory(id: BuildingCategory) {
  if (activeCategory.value === id && dockOpen.value) {
    dockOpen.value = false;
    return;
  }
  activeCategory.value = id;
  dockOpen.value = true;
}
// Big landmarks come after the small objects in "Dekorationen"
const LANDMARKS = new Set(['pink_spire', 'moon_observatory']);
const visibleItems = computed(() => registryItems.value
  .filter(i => i.category === activeCategory.value)
  .sort((a, b) => Number(LANDMARKS.has(a.id)) - Number(LANDMARKS.has(b.id))));
const categoryCount = (c: BuildingCategory) => registryItems.value.filter(i => i.category === c).length;
// Selecting a building elsewhere (shortcut, eyedropper) opens its tab.
watch(() => props.activeTool, (tool) => {
  const item = registryItems.value.find(i => i.id === tool);
  if (item) {
    activeCategory.value = item.category;
    dockOpen.value = true;
  }
});

interface TerrainTool { id: ToolId; label: string; title: string; kind: string; path: string }
const TERRAIN_TOOLS: TerrainTool[] = [
  { id: 'raise_terrace', label: 'Anheben', kind: 'special-terrace', title: 'Kachel eine Terrassen-Ebene anheben (klicken oder ziehen, bis zu 3 Ebenen)',
    path: 'M3 20h6v-5h6v-5h6M12 3v6m-3-3l3-3 3 3' },
  { id: 'lower_terrace', label: 'Absenken', kind: 'special-terrace', title: 'Kachel eine Terrassen-Ebene absenken (klicken oder ziehen)',
    path: 'M3 20h6v-5h6v-5h6M12 3v6m-3-3l3 3 3-3' },
  { id: 'dig_canal', label: 'Wasserlauf', kind: 'special-water', title: 'Einen stillen Wasserlauf in die Wiese graben',
    path: 'M3 15c2.5-2 5-2 7.5 0s5 2 7.5 0 2.5-1.5 3-1M3 19c2.5-2 5-2 7.5 0s5 2 7.5 0 2.5-1.5 3-1M13 4l4 4-6 6H7v-4l6-6z' },
  { id: 'demolish', label: 'Abriss', kind: 'special-demo', title: 'Bauwerk oder oberstes Geschoss abtragen, Wasserlauf wieder mit Wiese füllen',
    path: 'M5 7h14M9 7V4h6v3m-7 3v7m4-7v7m4-7v7M6 7l1 13h10l1-13' }
];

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
      <span v-if="floatingTooltip.info" class="tt-info">{{ floatingTooltip.info }}</span>
    </div>

    <!-- Top Left Brand & Action Bar -->
    <div class="hud-top-left">
      <div class="brand-card">
        <div>
          <h1>DREAMCORE HAVEN</h1>
          <p>Schwebendes Traum-Diorama</p>
        </div>
        <button type="button" class="world-menu-btn" aria-haspopup="dialog" @click="emit('open-worlds')">Karten</button>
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
        <button class="icon-btn" title="Bauwerk drehen (R / kurzer Rechtsklick)" @click="emit('rotate')">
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
        <button class="icon-btn danger-hover" title="Traum-Diorama zurücksetzen" @click="emit('reset')">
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

      <transition name="fade">
        <div v-if="dreamerInfo" class="dreamer-card" role="status" aria-live="polite">
          <div class="dreamer-card-head">
            <span class="dreamer-dot" aria-hidden="true"></span>
            <strong>{{ dreamerInfo.name }}</strong>
            <span class="dreamer-mood">{{ dreamerInfo.mood }}</span>
            <button type="button" class="dreamer-close" title="Auswahl aufheben (Esc)"
              aria-label="Auswahl aufheben" @click="emit('dreamer-close')">×</button>
          </div>
          <p class="dreamer-activity">{{ dreamerInfo.activity }}</p>
          <p class="dreamer-home">Wohnt in: {{ dreamerInfo.home }}</p>
          <button type="button" class="pill-toggle dreamer-follow" :class="{ on: dreamerInfo.following }"
            :disabled="dreamerInfo.atHome"
            :title="dreamerInfo.atHome ? 'Ist gerade zu Hause' : 'Die Kamera folgt diesem Träumer (WASD beendet)'"
            @click="emit('dreamer-follow', !dreamerInfo.following)">
            {{ dreamerInfo.following ? 'Kamera folgt' : 'Folgen' }}
          </button>
        </div>
      </transition>
    </div>

    <!-- Top Right Atmosphere Panel -->
    <div class="atmo-panel" :class="{ collapsed: !atmoOpen }">
      <button type="button" class="atmo-header" :aria-expanded="atmoOpen"
        :title="atmoOpen ? 'Atmosphäre & Grafik einklappen' : 'Atmosphäre & Grafik ausklappen'"
        @click="atmoOpen = !atmoOpen">
        <span class="panel-section-label">Atmosphäre</span>
        <span class="atmo-badge">{{ moodLabel }}</span>
        <svg class="fold-chevron" :class="{ open: atmoOpen }" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <label class="slider-row">
        <span>Stimmung</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.005"
          :value="timeOfDay"
          @input="emit('update-time', parseFloat(($event.target as HTMLInputElement).value))"
        />
      </label>

      <template v-if="atmoOpen">

      <div class="mood-presets" role="group" aria-label="Stimmungs-Voreinstellungen">
        <button v-for="preset in MOOD_PRESETS" :key="preset.value" type="button"
          class="pill-toggle" :class="{ on: moodLabel === preset.label }"
          :title="preset.label"
          @click="emit('update-time', preset.value)">{{ preset.short }}</button>
      </div>

      <div class="toggle-row">
        <span>Traumzeit läuft</span>
        <button
          type="button"
          class="pill-toggle"
          :class="{ on: moodCycle }"
          title="Die Stimmung wandert langsam von selbst durch Morgen, Tag, Goldene Stunde, Dämmerung und Nacht"
          @click="emit('update-mood-cycle', !moodCycle)"
        >
          {{ moodCycle ? 'An' : 'Aus' }}
        </button>
      </div>

      <label class="slider-row">
        <span>Traumdrift</span>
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
        <span>Bodennebel</span>
        <button type="button" class="pill-toggle" :class="{ on: mistEnabled }"
          aria-label="Bodennebel" :aria-pressed="mistEnabled" @click="emit('update-mist', !mistEnabled)">
          {{ mistEnabled ? 'An' : 'Aus' }}
        </button>
      </div>

      <div class="toggle-row">
        <span>Traum-Bloom</span>
        <button
          type="button"
          class="pill-toggle"
          :class="{ on: bloomEnabled }"
          @click="emit('update-bloom', !bloomEnabled)"
        >
          {{ bloomEnabled ? 'An' : 'Aus' }}
        </button>
      </div>

      <div class="toggle-row" title="Vorschau: neue Fahrgeschäfte im surrealen Stil und eine ruhigere, harmonischere Stadt (Hausfarben, Dächer, Farben und Lichter). Nur die Darstellung wechselt, dein Spielstand bleibt gleich.">
        <span>Gebäude-Redesign</span>
        <button
          type="button"
          class="pill-toggle"
          :class="{ on: graphicsOptions.surrealRedesign }"
          :aria-pressed="graphicsOptions.surrealRedesign"
          @click="emit('update-graphics', 'surrealRedesign', !graphicsOptions.surrealRedesign)"
        >
          {{ graphicsOptions.surrealRedesign ? 'Surreal-Test' : 'Original' }}
        </button>
      </div>

      <div class="graphics-options" role="group" aria-label="Grafikeffekte">
        <button v-for="effect in graphicsControls" :key="effect.id" type="button"
          class="pill-toggle" :class="{ on: graphicsOptions[effect.id] }"
          :aria-pressed="graphicsOptions[effect.id]" :title="effect.hint"
          @click="emit('update-graphics', effect.id, !graphicsOptions[effect.id])">{{ effect.label }}</button>
      </div>

      </template>

      <div class="perf-meta-row">
        <span v-if="dreamers && dreamers.residents > 0"
          title="Träumer: wie viele gerade unterwegs sind und wie viele insgesamt in den Häusern wohnen">
          Träumer <strong>{{ dreamers.outside }} / {{ dreamers.residents }}</strong>
        </span>
        <span v-else></span>
        <span>FPS <strong>{{ fps ?? '–' }}</strong></span>
      </div>
      <div v-if="atmoOpen && drawCalls !== undefined && drawCalls > 0" class="perf-meta-row">
        <span>Draw-Calls</span>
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

      <div class="toolbar-glass" :class="{ collapsed: !dockOpen }">
        <!-- Terrain tools: compact 2×2 icon grid, names in the tooltip -->
        <div v-if="dockOpen" class="terrain-tools">
          <button
            v-for="t in TERRAIN_TOOLS"
            :key="t.id"
            class="tool-chip"
            :class="[t.kind, { active: activeTool === t.id }]"
            :title="`${t.label}: ${t.title}`"
            :aria-label="t.label"
            @click="selectOrToggle(t.id)"
          >
            <svg viewBox="0 0 24 24" class="tool-icon">
              <path :d="t.path" stroke="currentColor" stroke-width="1.75" fill="none" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </div>

        <div v-if="dockOpen" class="toolbar-divider"></div>

        <!-- Buildings, one category at a time (generated from BUILDING_REGISTRY) -->
        <div class="building-dock">
          <div class="category-tabs" role="tablist">
            <button
              v-for="c in CATEGORY_TABS"
              :key="c.id"
              type="button"
              role="tab"
              class="category-tab"
              :class="{ active: activeCategory === c.id }"
              :aria-selected="activeCategory === c.id"
              @click="pickCategory(c.id)"
            >
              {{ c.label }} <span class="count">{{ categoryCount(c.id) }}</span>
            </button>
            <button type="button" class="dock-fold" :aria-expanded="dockOpen"
              :title="dockOpen ? 'Bauleiste einklappen' : 'Bauleiste ausklappen'"
              @click="dockOpen = !dockOpen">
              <svg class="fold-chevron" :class="{ open: !dockOpen }" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
          <div v-if="dockOpen" class="building-cards">
            <button
              v-for="item in visibleItems"
              :key="item.id"
              class="tool-card"
              :class="{ active: activeTool === item.id }"
              :title="`${item.placementBadge} · ${item.footprintText} — ${item.description}`"
              @click="selectOrToggle(item.id)"
            >
              <svg viewBox="0 0 24 24" class="tool-icon" v-html="item.iconSvg"></svg>
              <span class="tool-label">{{ item.label }}</span>
            </button>
          </div>
          <div v-if="dockOpen && activeCategory === 'city' && activeTool === SHOP_TYPE"
            class="shop-variants" role="group" aria-labelledby="shop-variants-label">
            <span id="shop-variants-label">Ladenart</span>
            <button v-for="variant in SHOP_VARIANTS" :key="variant.id" type="button"
              class="pill-toggle" :class="{ on: shopVariant === variant.id }" :aria-pressed="shopVariant === variant.id"
              @click="emit('update-shop-variant', variant.id)">{{ variant.label }}</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

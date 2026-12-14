<script setup lang="ts">
import type { DreamerInfo } from '../engine/Dreamers';
import type { MusicStyle } from '../engine/AudioManager';
import type { WakingMode } from '../audio/wakingScore';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  BuildingCategory,
  PlacementRule,
  getAllBuildingDefinitions
} from '../engine/buildingRegistry';
import type { GraphicsOption, GridMode, HoverInfo } from '../engine/SceneManager';
import { reflectionLabels, type ReflectionQuality } from '../engine/WaterReflection';
import { MOOD_CYCLE_END, type ToolId } from '../state/worldState';
import { MOOD_PRESETS, describeMood } from '../engine/dreamMoods';
import { SHOP_TYPE, SHOP_VARIANTS, type ShopVariant } from '../engine/shopVariants';
import { designThumbnail } from '../engine/designThumbnails';

export interface BuildingUiMeta {
  id: string;
  label: string;
  description: string;
  iconSvg: string;
  category: BuildingCategory;
  footprintText: string;
  placementBadge: string;
  maxLevel: number;
  designs?: { id: string; label: string }[];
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
  designChoices: Record<string, string>;
  timeOfDay: number;
  windStrength: number;
  gridMode: GridMode;
  bloomEnabled: boolean;
  reflections: ReflectionQuality;
  graphicsOptions: Record<GraphicsOption, boolean>;
  moodCycle: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isMuted: boolean;
  musicVolume: number;
  musicStyle: MusicStyle;
  wakingMode: WakingMode;
  sfxVolume: number;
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
  (e: 'update-design', type: string, design: string): void;
  (e: 'rotate'): void;
  (e: 'cam-rotate', dir: 1 | -1): void;
  (e: 'undo'): void;
  (e: 'redo'): void;
  (e: 'reset'): void;
  (e: 'open-worlds'): void;
  (e: 'screenshot'): void;
  (e: 'toggle-mute'): void;
  (e: 'update-music-volume', value: number): void;
  (e: 'update-music-style', value: MusicStyle): void;
  (e: 'update-waking-mode', value: WakingMode): void;
  (e: 'update-sfx-volume', value: number): void;
  (e: 'update-time', val: number): void;
  (e: 'update-wind', val: number): void;
  (e: 'update-grid-mode', mode: GridMode): void;
  (e: 'update-bloom', val: boolean): void;
  (e: 'update-reflections', val: ReflectionQuality): void;
  (e: 'update-graphics', option: GraphicsOption, enabled: boolean): void;
  (e: 'update-mood-cycle', val: boolean): void;
  (e: 'dreamer-follow', on: boolean): void;
  (e: 'dreamer-close'): void;
  (e: 'walk'): void;
  (e: 'dreamer-eyes'): void;
}>();

const gridModes = { auto: 'Auto', on: 'An', off: 'Aus' } as const;
const musicStyles = { waking: 'Somewhere Before Waking', fold: 'The Fold', original: 'Klassisch' } as const;
const wakingModes = { still: 'Still', beat: 'Mit Beat', auto: 'Auto' } as const;
type GraphicsControl = { id: GraphicsOption; label: string; hint: string };
const lightControls = [
  { id: 'filmGlow', label: 'Filmisches Leuchten', hint: 'Breiter Lichtschein um Fenster, Laternen, Kugeln und Portale. Funktioniert auch ohne Traum-Bloom.' },
  { id: 'lightBalance', label: 'Lichtbalance', hint: 'Pfirsichfarbenes Abendlicht, lavendelfarbene Schatten und kräftigeres Grün beim samtigen Boden' },
  { id: 'indirectLight', label: 'Indirektes Licht', hint: 'Fassaden, Wiesen, Pools und warme Fenster färben ihre Umgebung sanft ein' },
  { id: 'prismLight', label: 'Prismenlicht', hint: 'Helle Flächen und Lichtkanten schimmern in mehreren Farben' },
  { id: 'materialShimmer', label: 'Materialschimmer', hint: 'Sanfter Glanz auf Glas, Keramik und Metall, feiner Putz und räumliche Fenster' },
] satisfies GraphicsControl[];
const waterControls = [
  { id: 'waterLight', label: 'Wasserlicht', hint: 'Sanfte Lichtmuster im Flachwasser, an Ufern, Brücken und Poolwänden' },
  { id: 'extendedMist', label: 'Bodennebel', hint: 'Nebel fließt über Terrassen und sammelt sich in Tälern und unter Brücken' },
] satisfies GraphicsControl[];
const imageControls = [
  { id: 'dreamGrade', label: 'Traumfarben', hint: 'Schatten leicht violett, Lichter leicht rosé' },
  { id: 'colorDrift', label: 'Farbdrift', hint: 'Fassaden, Pflaster und Schatten wechseln sanft ihren Farbton' },
  { id: 'dreamWaves', label: 'Bildwellen', hint: 'Traumdrift regelt die Stärke der Wellen auch beim Bauen. Beim Heranzoomen wird die Bewegung schwächer.' },
  { id: 'vignette', label: 'Vignette', hint: 'Dunkelt die Bildränder sanft ab' },
] satisfies GraphicsControl[];
const landscapeControls = [
  { id: 'dreamLawn', label: 'Traumrasen', hint: 'Weicher, kurzer Rasen mit feiner Grasstruktur beim Heranzoomen und seidigem Windschimmer. Aus stellt den bisherigen Boden wieder her.' },
  { id: 'meadowFlowers', label: 'Wiesenblüten', hint: 'Vereinzelte kleine Blütengruppen im Rasen beim Heranzoomen einblenden' },
  { id: 'shoreGrass', label: 'Ufergräser', hint: 'Niedrige Gräser, silberblaue Halme und Schilfspitzen in lockeren Gruppen am Wasser. Gesetzte Bäume bleiben immer sichtbar.' },
  { id: 'softMeadow', label: 'Samtiger Boden', hint: 'Weiche Wiesenflächen für die bisherige Bodendarstellung (wirkt bei ausgeschaltetem Traumrasen)' },
] satisfies GraphicsControl[];
const qualityControls = [
  { id: 'antialias', label: 'Kantenglättung', hint: 'Glättet gezackte Bildkanten mit FXAA' },
  { id: 'contactShadows', label: 'Kontaktschatten', hint: 'Weiche Schatten an Gebäudefüßen und in Ecken' },
] satisfies GraphicsControl[];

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
    maxLevel: d.maxLevel,
    designs: d.designs?.filter(design => !design.hidden).map(({ id, label }) => ({ id, label }))
  }))
);

// Design picker: buildings with several looks open a small menu with preview
// pictures; the pick applies to new buildings, a click on a placed one then
// only changes its colour.
const designMenuFor = ref<string | null>(null);
const designMenu = ref<HTMLElement | null>(null);
const buildingCards = ref<HTMLElement | null>(null);
const categoryTabs = ref<HTMLElement | null>(null);
const thumbnails = ref<Record<string, string>>({});
const designMenuItem = computed(() => registryItems.value.find(i => i.id === designMenuFor.value && i.designs));
function chosenDesign(item: BuildingUiMeta): string | undefined {
  const chosen = props.designChoices[item.id];
  return item.designs?.some(d => d.id === chosen) ? chosen : item.designs?.[0]?.id;
}
function chosenDesignLabel(item: BuildingUiMeta): string | undefined {
  const id = chosenDesign(item);
  return item.designs?.find(d => d.id === id)?.label;
}
function thumbnailKey(item: BuildingUiMeta, design = chosenDesign(item)): string {
  const shop = item.id === SHOP_TYPE ? props.shopVariant : '';
  return `${item.id}:${design ?? ''}:${shop}:${props.graphicsOptions.surrealRedesign}`;
}
function requestThumbnail(item: BuildingUiMeta, design = chosenDesign(item)) {
  const key = thumbnailKey(item, design);
  if (thumbnails.value[key]) return;
  const shop = item.id === SHOP_TYPE ? props.shopVariant : undefined;
  designThumbnail(item.id, props.graphicsOptions.surrealRedesign, design, shop).then(url => {
    if (url) thumbnails.value[key] = url;
  });
}
function openDesignMenu(item: BuildingUiMeta) {
  designMenuFor.value = item.id;
  for (const design of item.designs ?? []) {
    requestThumbnail(item, design.id);
  }
}
function toggleDesignMenu(item: BuildingUiMeta, event: MouseEvent) {
  if (designMenuFor.value === item.id) {
    designMenuFor.value = null;
    return;
  }
  openDesignMenu(item);
  if (event.detail === 0) {
    nextTick(() => designMenu.value?.querySelector<HTMLButtonElement>('.design-option.on')?.focus());
  }
}
function pickDesign(item: BuildingUiMeta, design: string) {
  emit('update-design', item.id, design);
  if (props.activeTool !== item.id) emit('select-tool', item.id);
  closeDesignMenu();
}
function closeDesignMenu() {
  const id = designMenuFor.value;
  designMenuFor.value = null;
  if (id) buildingCards.value?.querySelector<HTMLButtonElement>(`[data-tool="${CSS.escape(id)}"] .design-toggle`)?.focus();
}
function dismissDesignMenuOnEscape(event: KeyboardEvent) {
  if (!designMenuFor.value) return;
  event.stopPropagation();
  closeDesignMenu();
}
function dismissDesignMenuOnOutsidePress(event: PointerEvent) {
  if (!designMenuFor.value) return;
  const target = event.target as Node;
  if (designMenu.value?.contains(target)) return;
  if ((target as HTMLElement).closest?.('.design-toggle')) return;
  designMenuFor.value = null;
}
onMounted(() => document.addEventListener('pointerdown', dismissDesignMenuOnOutsidePress));
onBeforeUnmount(() => document.removeEventListener('pointerdown', dismissDesignMenuOnOutsidePress));
watch(() => props.activeTool, tool => {
  if (designMenuFor.value && designMenuFor.value !== tool) designMenuFor.value = null;
});

const moodLabel = computed(() => describeMood(props.timeOfDay));
const audioOpen = ref(false);
const audioControls = ref<HTMLElement | null>(null);
const audioButton = ref<HTMLButtonElement | null>(null);

function dismissAudioOnOutsidePress(event: PointerEvent) {
  if (audioOpen.value && event.target instanceof Node && !audioControls.value?.contains(event.target)) {
    audioOpen.value = false;
  }
}

function dismissAudioOnEscape(event: KeyboardEvent) {
  if (!audioOpen.value) return;
  event.stopPropagation();
  audioOpen.value = false;
  audioButton.value?.focus();
}

onMounted(() => document.addEventListener('pointerdown', dismissAudioOnOutsidePress));
onBeforeUnmount(() => document.removeEventListener('pointerdown', dismissAudioOnOutsidePress));

// One category at a time. Narrow layouts scroll within the dock.
const CATEGORY_TABS: { id: BuildingCategory; label: string }[] = [
  { id: 'city', label: 'Wohnen & Wege' },
  { id: 'decor', label: 'Dekorationen' },
  { id: 'nature', label: 'Natur' },
  { id: 'water', label: 'Wasser' },
  { id: 'park', label: 'Vergnügungspark' },
  { id: 'pool', label: 'Schwimmbad' }
];
const activeCategory = ref<BuildingCategory>('city');
// When the category or the available width changes, bring the active tab into view.
function revealActiveCategory() {
  const row = categoryTabs.value;
  const tab = row?.querySelector<HTMLElement>('.category-tab.active');
  if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
  const bounds = row.getBoundingClientRect();
  const tabBounds = tab.getBoundingClientRect();
  if (tabBounds.left >= bounds.left && tabBounds.right <= bounds.right) return;
  const offset = tabBounds.left - bounds.left;
  row.scrollLeft += offset - (row.clientWidth - tab.offsetWidth) / 2;
}
watch(activeCategory, revealActiveCategory, { flush: 'post' });
watch(categoryTabs, (row, _, onCleanup) => {
  if (!row) return;
  const observer = new ResizeObserver(revealActiveCategory);
  observer.observe(row);
  onCleanup(() => observer.disconnect());
}, { flush: 'post' });

// Both panels fold away so the diorama keeps the screen; the choice is remembered.
function storedFlag(key: string, fallback: boolean): boolean {
  const v = localStorage.getItem(key);
  return v === null ? fallback : v === '1';
}
const atmoOpen = ref(storedFlag('dreamcore_hud_atmo_open', false));
const atmoSections = [
  { id: 'effects', label: 'Licht & Glanz', defaultOpen: true, controls: lightControls },
  { id: 'water', label: 'Wasser & Nebel', defaultOpen: false, controls: waterControls },
  { id: 'image', label: 'Farben & Kamera', defaultOpen: false, controls: imageControls },
  { id: 'landscape', label: 'Boden & Vegetation', defaultOpen: false, controls: landscapeControls },
  { id: 'display', label: 'Grafik & Anzeige', defaultOpen: storedFlag('dreamcore_hud_atmo_quality_open', false), controls: qualityControls }
] as const;
type AtmoSection = typeof atmoSections[number]['id'];
const sectionStorageKey = (id: AtmoSection) => `dreamcore_hud_atmo_${id}_open`;
const sectionOpen = ref(Object.fromEntries(atmoSections.map(section => [
  section.id, storedFlag(sectionStorageKey(section.id), section.defaultOpen)
])));
function toggleAtmoSection(id: AtmoSection) {
  sectionOpen.value[id] = !sectionOpen.value[id];
  localStorage.setItem(sectionStorageKey(id), sectionOpen.value[id] ? '1' : '0');
}
const showPerformance = ref(storedFlag('dreamcore_hud_show_performance', true));
const dockOpen = ref(storedFlag('dreamcore_hud_dock_open', true));
watch(atmoOpen, v => localStorage.setItem('dreamcore_hud_atmo_open', v ? '1' : '0'));
watch(showPerformance, v => localStorage.setItem('dreamcore_hud_show_performance', v ? '1' : '0'));
watch(dockOpen, v => localStorage.setItem('dreamcore_hud_dock_open', v ? '1' : '0'));
function pickCategory(id: BuildingCategory) {
  designMenuFor.value = null;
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
watch(() => dockOpen.value ? visibleItems.value.map(item => thumbnailKey(item)) : [], () => {
  if (dockOpen.value) visibleItems.value.forEach(item => requestThumbnail(item));
  const item = designMenuItem.value;
  if (item) item.designs?.forEach(design => requestThumbnail(item, design.id));
}, { immediate: true, flush: 'post' });

const canScrollBack = ref(false);
const canScrollForward = ref(false);
function updateGalleryArrows() {
  const strip = buildingCards.value;
  if (!strip) return;
  canScrollBack.value = strip.scrollLeft > 1;
  canScrollForward.value = strip.scrollWidth - strip.clientWidth - strip.scrollLeft > 1;
}

function scrollGallery(direction: -1 | 1) {
  const strip = buildingCards.value;
  const first = strip?.firstElementChild;
  if (!strip || !first) return;
  const gap = Number.parseFloat(getComputedStyle(strip).columnGap);
  const stride = first.getBoundingClientRect().width + gap;
  const page = Math.max(1, Math.floor((strip.clientWidth + gap) / stride)) * stride;
  const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  strip.scrollBy({ left: page * direction, behavior: smooth ? 'smooth' : 'auto' });
}

watch(buildingCards, (strip, _, onCleanup) => {
  if (!strip) return;
  const observer = new ResizeObserver(updateGalleryArrows);
  observer.observe(strip);
  onCleanup(() => observer.disconnect());
}, { flush: 'post' });

watch(activeCategory, () => {
  if (buildingCards.value) buildingCards.value.scrollLeft = 0;
  updateGalleryArrows();
}, { flush: 'post' });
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

// A building with several looks opens its design menu when chosen
function pickBuilding(item: BuildingUiMeta) {
  const wasActive = props.activeTool === item.id;
  selectOrToggle(item.id as ToolId);
  if ((item.designs?.length ?? 0) > 1 && !wasActive) openDesignMenu(item);
  else if (wasActive) designMenuFor.value = null;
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
          type="button"
          class="icon-btn"
          :title="isMuted ? 'Audio aktivieren' : 'Audio stummschalten'"
          :aria-label="isMuted ? 'Audio aktivieren' : 'Audio stummschalten'"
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
        <div ref="audioControls" class="audio-controls" @keydown.esc="dismissAudioOnEscape">
          <button ref="audioButton" type="button" class="icon-btn" :class="{ 'is-selected': audioOpen }"
            title="Lautstärke" aria-label="Lautstärke" :aria-expanded="audioOpen"
            aria-controls="audio-popover" @click="audioOpen = !audioOpen">
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path d="M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2M11 4v4M7 10v4m7 2v4"
                stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" />
            </svg>
          </button>
          <div v-show="audioOpen" id="audio-popover" class="atmo-panel audio-popover"
            role="group" aria-label="Lautstärke">
            <label class="slider-row">
              <span>Musik</span>
              <input type="range" min="0" max="1" step="0.01" :value="musicVolume"
                @input="emit('update-music-volume', ($event.target as HTMLInputElement).valueAsNumber)" />
            </label>
            <label class="toggle-row">
              <span>Stück</span>
              <select :value="musicStyle"
                @change="emit('update-music-style', ($event.target as HTMLSelectElement).value as MusicStyle)">
                <option v-for="(label, style) in musicStyles" :key="style" :value="style">{{ label }}</option>
              </select>
            </label>
            <template v-if="musicStyle === 'waking'">
              <div class="grid-options" role="group" aria-label="Fassung">
                <button v-for="(label, mode) in wakingModes" :key="mode" type="button"
                  class="pill-toggle" :class="{ on: wakingMode === mode }" :aria-pressed="wakingMode === mode"
                  :title="mode === 'auto' ? 'Blendet den Beat zur goldenen Stunde ein' : label"
                  @click="emit('update-waking-mode', mode)">{{ label }}</button>
              </div>
              <small v-if="wakingMode === 'auto'">Der Beat setzt zur goldenen Stunde ein.</small>
            </template>
            <label class="slider-row">
              <span>Effekte</span>
              <input type="range" min="0" max="1" step="0.01" :value="sfxVolume"
                @input="emit('update-sfx-volume', ($event.target as HTMLInputElement).valueAsNumber)" />
            </label>
          </div>
        </div>
        <button type="button" class="icon-btn walk-button" title="Spaziermodus · Hier losgehen"
          aria-label="Spaziermodus" @click="emit('walk')">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"
            fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="13.8" cy="3.6" r="1.8" />
            <path d="M5 12.5 7 8.7l5.2-1.6 3.5 4 3.7.8M12.2 7.1 10.6 14l4.6 2.7 1.4 5M10.6 14 8.7 18 5 21.3" />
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
          <div class="dreamer-actions">
          <button type="button" class="pill-toggle dreamer-follow" :class="{ on: dreamerInfo.following }"
            :disabled="dreamerInfo.atHome"
            :title="dreamerInfo.atHome ? 'Ist gerade zu Hause' : 'Die Kamera folgt diesem Träumer (WASD beendet)'"
            @click="emit('dreamer-follow', !dreamerInfo.following)">
            {{ dreamerInfo.following ? 'Kamera folgt' : 'Folgen' }}
          </button>
          <button v-if="!dreamerInfo.atHome" type="button" class="pill-toggle dreamer-eyes"
            title="Durch seine Augen sehen" aria-label="Durch seine Augen sehen"
            @click="emit('dreamer-eyes')">
            <svg viewBox="0 0 24 24" width="16" height="12" aria-hidden="true">
              <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" fill="none"
                stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
              <circle cx="12" cy="12" r="3" fill="currentColor" />
            </svg>
          </button>
          </div>
        </div>
      </transition>
    </div>

    <!-- Top Right Atmosphere Panel -->
    <div class="atmo-panel atmosphere-controls">
      <button type="button" class="atmo-header" :aria-expanded="atmoOpen" aria-controls="atmo-options"
        @click="atmoOpen = !atmoOpen">
        <span class="panel-section-label">Atmosphäre</span>
        <span class="atmo-mood">{{ moodLabel }}</span>
        <svg class="fold-chevron" :class="{ open: atmoOpen }" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <div class="atmo-time-row">
        <svg class="atmo-time-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" />
        </svg>
        <div class="atmo-time-scale">
          <input type="range" min="0" :max="MOOD_CYCLE_END" step="0.005" :value="timeOfDay"
            aria-label="Tageszeit" :aria-valuetext="moodLabel"
            @input="emit('update-time', ($event.target as HTMLInputElement).valueAsNumber)"
            @keydown.left.stop @keydown.right.stop @keydown.up.stop @keydown.down.stop />
          <div class="atmo-time-ticks" aria-hidden="true">
            <span v-for="preset in MOOD_PRESETS" :key="preset.value"></span>
            <span></span>
          </div>
        </div>
        <svg class="atmo-time-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20.5 15A9 9 0 0 1 9 3.5 9 9 0 1 0 20.5 15Z" />
        </svg>
        <button type="button" class="atmo-cycle"
          aria-label="Automatische Traumzeit" :aria-pressed="moodCycle"
          :title="moodCycle ? 'Traumzeit pausieren' : 'Traumzeit starten'"
          @click="emit('update-mood-cycle', !moodCycle)">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path v-if="moodCycle" d="M7 5h3v14H7zm7 0h3v14h-3z" />
            <path v-else d="M8 5l11 7-11 7z" />
          </svg>
        </button>
      </div>

      <slot />
      <Transition name="atmo-fold">
        <div v-show="atmoOpen" id="atmo-options" class="atmo-options" :inert="!atmoOpen">
          <label class="slider-row atmo-drift" title="Regelt die Bewegung von Wasser, Pflanzen, Nebel und aktivierten Bildwellen">
            <span>Traumdrift</span>
            <input type="range" min="0" max="1" step="0.01" :value="windStrength"
              @input="emit('update-wind', ($event.target as HTMLInputElement).valueAsNumber)"
              @keydown.left.stop @keydown.right.stop @keydown.up.stop @keydown.down.stop />
          </label>

          <div v-for="section in atmoSections" :key="section.id" class="atmo-section">
            <button type="button" class="atmo-section-header" :aria-expanded="sectionOpen[section.id]"
              :aria-controls="`atmo-${section.id}`" @click="toggleAtmoSection(section.id)">
              {{ section.label }}
              <svg class="fold-chevron" :class="{ open: sectionOpen[section.id] }" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <Transition name="atmo-fold">
              <div v-show="sectionOpen[section.id]" :id="`atmo-${section.id}`" :inert="!sectionOpen[section.id]">
                <div class="atmo-effect-grid" role="group" :aria-label="section.label">
                  <button v-if="section.id === 'effects'" type="button" class="atmo-effect" :aria-pressed="bloomEnabled"
                    title="Weicher Lichtschein um besonders helle Stellen" @click="emit('update-bloom', !bloomEnabled)">Traum-Bloom</button>
                  <button v-for="effect in section.controls"
                    :key="effect.id" type="button" class="atmo-effect"
                    :aria-pressed="graphicsOptions[effect.id]" :title="effect.hint"
                    @click="emit('update-graphics', effect.id, !graphicsOptions[effect.id])">{{ effect.label }}</button>
                  <div v-if="section.id === 'water'" class="reflection-quality" role="group" aria-labelledby="reflection-label">
                    <span id="reflection-label">Wasserspiegelungen</span>
                    <div class="grid-options">
                      <button v-for="(label, quality) in reflectionLabels" :key="quality" type="button"
                        class="pill-toggle" :class="{ on: reflections === quality }" :aria-pressed="reflections === quality"
                        @click="emit('update-reflections', quality)">{{ label }}</button>
                    </div>
                  </div>
                </div>
                <div v-if="section.id === 'display'" class="atmo-display">
                  <div class="toggle-row">
                    <span id="grid-label">Bauraster</span>
                    <div class="grid-options" role="group" aria-labelledby="grid-label">
                      <button v-for="(label, mode) in gridModes" :key="mode" type="button"
                        class="pill-toggle" :class="{ on: gridMode === mode }" :aria-pressed="gridMode === mode"
                        @click="emit('update-grid-mode', mode)">{{ label }}</button>
                    </div>
                  </div>
                  <button type="button" class="atmo-effect" :aria-pressed="showPerformance"
                    title="FPS und Draw-Calls anzeigen" @click="showPerformance = !showPerformance">
                    Leistungsdaten
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </div>
      </Transition>

      <div v-if="dreamers?.residents || showPerformance" class="perf-meta-row">
        <span v-if="dreamers && dreamers.residents > 0"
          title="Träumer unterwegs / Träumer insgesamt">
          Träumer <strong>{{ dreamers.outside }}/{{ dreamers.residents }}</strong>
        </span>
        <span v-if="showPerformance" class="atmo-perf">
          <span v-if="atmoOpen && drawCalls !== undefined && drawCalls > 0" title="Draw-Calls">
            Draw-Calls <strong>{{ drawCalls }}</strong>
          </span>
          <span>FPS <strong>{{ fps ?? '–' }}</strong></span>
        </span>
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

      <div class="toolbar-glass" :class="{ collapsed: !dockOpen }" @keydown.esc="dismissDesignMenuOnEscape">
        <div class="building-header">
          <div ref="categoryTabs" class="category-tabs" role="group" aria-label="Baukategorien">
            <button v-for="c in CATEGORY_TABS" :key="c.id" type="button" class="category-tab"
              :class="{ active: activeCategory === c.id }" :aria-pressed="activeCategory === c.id"
              @click="pickCategory(c.id)">{{ c.label }}</button>
          </div>
          <button type="button" class="dock-fold" :aria-expanded="dockOpen" aria-controls="building-dock"
            :aria-label="dockOpen ? 'Bauleiste einklappen' : 'Bauleiste ausklappen'"
            :title="dockOpen ? 'Bauleiste einklappen' : 'Bauleiste ausklappen'"
            @click="dockOpen = !dockOpen; designMenuFor = null">
            <svg class="fold-chevron" :class="{ open: !dockOpen }" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </div>

        <div v-if="dockOpen" id="building-dock" class="building-dock">
          <div class="building-tools">
            <div class="terrain-tools" role="group" aria-label="Geländewerkzeuge">
              <button v-for="t in TERRAIN_TOOLS" :key="t.id" type="button" class="tool-chip"
                :class="[t.kind, { active: activeTool === t.id }]"
                :title="`${t.label} · ${t.title}`" :aria-label="t.label" :aria-pressed="activeTool === t.id"
                @click="selectOrToggle(t.id)">
                <svg viewBox="0 0 24 24" class="tool-icon" aria-hidden="true">
                  <path :d="t.path" stroke="currentColor" stroke-width="1.75" fill="none" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            </div>

            <button type="button" class="gallery-arrow" :disabled="!canScrollBack"
              :class="{ 'gallery-arrow-hidden': !canScrollBack && !canScrollForward }"
              title="Vorherige Bauwerke" aria-label="Vorherige Bauwerke" aria-controls="building-cards"
              @click="scrollGallery(-1)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
            </button>
            <div id="building-cards" ref="buildingCards" class="building-cards" role="group" aria-label="Bauwerke"
              @scroll.passive="updateGalleryArrows">
              <div v-for="item in visibleItems" :key="item.id" class="building-tile" :data-tool="item.id">
                <button type="button" class="tool-card" :class="{ active: activeTool === item.id }"
                  :aria-pressed="activeTool === item.id"
                  :title="[chosenDesignLabel(item), item.placementBadge, item.footprintText, item.description].filter(Boolean).join(' · ')"
                  @click="pickBuilding(item)">
                  <span class="tool-preview">
                    <img v-if="thumbnails[thumbnailKey(item)]" :src="thumbnails[thumbnailKey(item)]" alt="" draggable="false" />
                    <svg v-else viewBox="0 0 24 24" class="tool-icon" aria-hidden="true" v-html="item.iconSvg"></svg>
                  </span>
                  <span class="tool-label">{{ item.label }}</span>
                </button>
                <button v-if="(item.designs?.length ?? 0) > 1" type="button" class="design-toggle"
                  :aria-expanded="designMenuFor === item.id" :aria-label="`Bauform für ${item.label} wählen`"
                  aria-controls="build-design-menu" title="Bauform wählen" @click="toggleDesignMenu(item, $event)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
                </button>
              </div>
            </div>
            <button type="button" class="gallery-arrow" :disabled="!canScrollForward"
              :class="{ 'gallery-arrow-hidden': !canScrollBack && !canScrollForward }"
              title="Weitere Bauwerke" aria-label="Weitere Bauwerke" aria-controls="building-cards"
              @click="scrollGallery(1)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
            </button>
          </div>

          <div v-if="designMenuItem" id="build-design-menu" ref="designMenu" class="design-menu" role="group"
            aria-labelledby="build-design-title">
            <div id="build-design-title" class="design-menu-title">Bauform · {{ designMenuItem.label }}</div>
            <div class="design-options">
              <button v-for="design in designMenuItem.designs" :key="design.id" type="button" class="design-option"
                :class="{ on: chosenDesign(designMenuItem) === design.id }" :aria-pressed="chosenDesign(designMenuItem) === design.id"
                @click="pickDesign(designMenuItem, design.id)">
                <span class="design-thumb">
                  <img v-if="thumbnails[thumbnailKey(designMenuItem, design.id)]"
                    :src="thumbnails[thumbnailKey(designMenuItem, design.id)]" alt="" draggable="false" />
                  <svg v-else class="tool-icon" viewBox="0 0 24 24" aria-hidden="true" v-html="designMenuItem.iconSvg"></svg>
                </span>
                <span class="design-name">{{ design.label }}</span>
              </button>
            </div>
          </div>

          <div v-if="activeCategory === 'city' && activeTool === SHOP_TYPE" class="shop-variants"
            role="group" aria-labelledby="shop-variants-label">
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

<style scoped>
.utility-bar {
  position: relative;
}

.dreamer-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.dreamer-actions .dreamer-follow { margin-top: 0; }
.dreamer-eyes { display: inline-flex; align-items: center; padding-inline: 9px; }
.walk-button { color: #ffceae; }

.audio-controls {
  display: flex;
}

.audio-popover {
  top: calc(100% + 8px);
  right: auto;
  left: 0;
  width: min(260px, calc(100vw - 24px));
  z-index: 1;
}

.audio-popover select {
  flex: 1;
  min-width: 0;
  padding: 4px 5px;
  font: inherit;
  color: #ffe6ee;
  background: #392e54;
  border: 1px solid var(--hud-glass-edge);
  border-radius: 7px;
}

.audio-popover .pill-toggle { flex: 1; padding: 4px 3px; }
.audio-popover small { font-size: 0.7rem; color: #d7cbea; }
.audio-popover input[type='range'] { width: 68%; }
</style>

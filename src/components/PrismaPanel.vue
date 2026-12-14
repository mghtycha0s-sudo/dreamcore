<script setup lang="ts">
import type { PrismaAction, PrismaState } from '../engine/Prisma';

defineProps<{ state: PrismaState; standalone?: boolean }>();
const open = defineModel<boolean>('open', { required: true });
const emit = defineEmits<{ control: [action: PrismaAction] }>();

const effects = [
  {
    id: 'colour', key: 'F', label: 'Farbintensität', detail: 'Satte Farben und Lichtkanten',
    hint: 'Verstärkt die Farben der Tageszeit und lässt helle Konturen schillern.'
  },
  {
    id: 'breathing', key: 'B', label: 'Atmende Architektur', detail: 'Sanfte Bewegung und Schimmer',
    hint: 'Lässt die Gebäude langsam atmen und Perlmuttlicht über den Putz fließen.'
  },
  {
    id: 'patterns', key: 'K', label: 'Kaleidoskop', detail: 'Rosetten aus Sonne und Mond',
    hint: 'Zeigt verschachtelte Muster auf Wänden und Dächern. Am besten aus der Nähe sichtbar.'
  },
  {
    id: 'fusion', key: 'M', label: 'Verschmelzung', detail: 'Perlmuttlicht an Fugen',
    hint: 'Lässt Bögen und Gesimse im selben Licht schimmern. Besonders gut an den Ladenarkaden zu sehen.'
  },
  {
    id: 'trails', key: 'L', label: 'Nachbilder', detail: 'Farbige Spuren bei Bewegung',
    hint: 'Bewegte Figuren hinterlassen mehrere farbige Abbilder. Beim Spazieren mit V hinter die Figur wechseln und mit A und D hin und her laufen.'
  },
  {
    id: 'cosmos', key: 'H', label: 'Himmelsgeometrie', detail: 'Leuchtende Ringe zwischen den Sternen',
    hint: 'Licht wandert über Bögen und Fünfecke am Himmel. In der Dämmerung beim Spazieren nach oben schauen oder im Diorama herauszoomen.'
  }
] as const;

const needsMotion = (id: PrismaAction) => id === 'breathing' || id === 'trails';
</script>

<template>
  <section class="prisma" :class="{ standalone, folded: !open }" aria-label="Prisma"
    @mousedown.prevent @keydown.space.stop>
    <header>
      <button class="fold" type="button" :aria-expanded="open" aria-controls="prisma-effects"
        :aria-label="open ? 'Prisma einklappen' : 'Prisma ausklappen'" @click="open = !open">
        <svg class="prism" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2 22 17 12 22 2 17Z" fill="#b397ec" fill-opacity=".26" stroke="#edc8ff"/>
          <path d="M12 2v12L2 17Z" fill="#ffb38b" fill-opacity=".72"/>
          <path d="M12 14 22 17 12 22Z" fill="#91ebdf" fill-opacity=".85"/>
          <path d="M2 17 12 14 22 17M12 2v20" stroke="#ffe0ef" fill="none"/>
        </svg>
        Prisma
        <span v-if="!open">{{ state.strength }} %</span>
        <svg class="fold-chevron" :class="{ open }" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>
      <button class="power" type="button" title="Prisma ausschalten (P)" aria-label="Prisma ausschalten"
        aria-keyshortcuts="P" @click="emit('control', 'toggle')">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M10 2v8M6 4.7a7 7 0 1 0 8 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
        </svg>
        <kbd>P</kbd>
      </button>
    </header>
    <div v-show="open" id="prisma-effects">
      <button v-for="effect in effects" :key="effect.id" class="effect" type="button"
        :aria-label="effect.label" :aria-pressed="state[effect.id]" :aria-keyshortcuts="effect.key"
        :aria-describedby="'prisma-' + effect.id" :disabled="needsMotion(effect.id) && state.reducedMotion"
        :title="needsMotion(effect.id) && state.reducedMotion ? 'Bewegung ist im System reduziert.' : effect.hint"
        @click="emit('control', effect.id)">
        <span>{{ effect.label }}
          <small :id="'prisma-' + effect.id">{{ needsMotion(effect.id) && state.reducedMotion
            ? 'Bewegung im System reduziert' : effect.detail }}</small>
        </span>
        <kbd>{{ effect.key }}</kbd>
        <span class="switch" aria-hidden="true"></span>
      </button>
      <div class="strength">
        <span>Intensität</span>
        <button type="button" aria-label="Intensität verringern" :disabled="state.strength <= 10"
          @click="emit('control', 'decrease')">−</button>
        <output aria-label="Prisma-Intensität">{{ state.strength }} %</output>
        <button type="button" aria-label="Intensität erhöhen" :disabled="state.strength >= 100"
          @click="emit('control', 'increase')">+</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.prisma {
  flex: none;
  border-top: 1px solid #e8d8ff30;
  padding-top: 4px;
  color: #faf4ff;
  font-size: .79rem;
}
.standalone {
  position: absolute;
  top: calc(64px + env(safe-area-inset-top));
  right: calc(16px + env(safe-area-inset-right));
  width: min(282px, 100vw - 32px);
  max-height: calc(100dvh - 94px - env(safe-area-inset-top));
  overflow: auto;
  padding: 7px 11px;
  background: var(--hud-glass);
  border: 1px solid var(--hud-glass-edge);
  box-shadow: var(--hud-glass-shadow);
  border-radius: 14px;
  backdrop-filter: blur(12px);
}
.standalone.folded { width: fit-content; }
header, button, .strength { display: flex; align-items: center; gap: 8px; }
button {
  cursor: pointer;
  color: inherit;
  background: none;
  border: 0;
  border-radius: 8px;
  font: inherit;
  text-align: left;
}
button:hover:enabled { background: #e9dcff14; }
button:focus-visible { outline: 2px solid #ffd1b6; }
button:disabled { opacity: .5; cursor: default; }
.fold {
  flex: 1;
  min-height: 30px;
  padding: 0 4px 0 2px;
  color: #ffd1b6;
  font-weight: 750;
  letter-spacing: .1em;
  text-transform: uppercase;
}
.fold span { font-size: .74rem; font-weight: 500; letter-spacing: 0; color: #f0e2ff; }
.fold-chevron { margin-left: auto; }
.prism { width: 19px; height: 19px; }
.power { gap: 5px; padding: 5px; color: #ffd1b6; }
.power svg { width: 15px; height: 15px; }
kbd {
  display: grid;
  place-items: center;
  width: 19px;
  height: 19px;
  border: 1px solid #dfcdff40;
  border-radius: 5px;
  background: #ede3ff0c;
  color: #ebdfff;
  font: 600 .68rem 'Segoe UI', sans-serif;
}
.effect { width: 100%; padding: 5px 4px; font-weight: 600; }
.effect > span:first-child, .strength > span { flex: 1; }
small { display: block; font-size: .69rem; font-weight: 400; color: #d3cae6; }
.switch {
  width: 29px;
  height: 16px;
  border-radius: 10px;
  background: #ffffff33;
  padding: 3px;
}
.switch::after {
  content: '';
  display: block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #e8e1f8;
}
[aria-pressed="true"] .switch { background: #9ae3d5; }
[aria-pressed="true"] .switch::after { transform: translateX(13px); background: #31294e; }
.strength {
  margin-top: 4px;
  border-top: 1px solid #e8d8ff30;
  padding: 7px 3px 1px;
  color: #f2e7ff;
}
.strength button { width: 28px; height: 26px; justify-content: center; background: #ffffff18; font-size: 1rem; }
output { min-width: 46px; text-align: center; color: #ffd1b6; font-weight: 650; font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: no-preference) {
  .switch::after { transition: transform .16s ease; }
}
@media (max-width: 470px) {
  .standalone { top: calc(115px + env(safe-area-inset-top)); max-height: calc(100dvh - 270px); }
}
</style>

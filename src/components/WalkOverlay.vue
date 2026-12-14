<script setup lang="ts">
import { ref } from 'vue';

defineProps<{
  /** Whose eyes the camera looks through; null while walking freely. */
  eye?: { name: string; activity: string } | null;
  /** A ride to board nearby, or the one the player rides. */
  ride?: { label: string; riding: boolean; canLeave: boolean } | null;
  /** Camera behind the figure instead of in its eyes. */
  thirdPerson?: boolean;
}>();

const emit = defineEmits<{
  (e: 'exit'): void;
  (e: 'free'): void;
  (e: 'ride'): void;
  (e: 'view'): void;
  (e: 'look', dx: number, dy: number): void;
  (e: 'move', right: number, forward: number): void;
  (e: 'jump'): void;
}>();

// Separate captures allow a thumb on the stick while the other turns the view.
let lookId: number | null = null;
let lastX = 0, lastY = 0;
function beginLook(event: PointerEvent) {
  if (lookId !== null) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  lookId = event.pointerId;
  lastX = event.clientX;
  lastY = event.clientY;
}

function look(event: PointerEvent) {
  if (event.pointerId !== lookId) return;
  emit('look', event.clientX - lastX, event.clientY - lastY);
  lastX = event.clientX;
  lastY = event.clientY;
}

let stickId: number | null = null;
let centerX = 0, centerY = 0;
const thumb = ref('');
function beginMove(event: PointerEvent) {
  if (stickId !== null) return;
  const pad = event.currentTarget as HTMLElement;
  pad.setPointerCapture(event.pointerId);
  stickId = event.pointerId;
  const box = pad.getBoundingClientRect();
  centerX = box.x + box.width / 2;
  centerY = box.y + box.height / 2;
  move(event);
}

function move(event: PointerEvent) {
  if (event.pointerId !== stickId) return;
  const dx = event.clientX - centerX, dy = event.clientY - centerY;
  const radius = Math.max(34, Math.hypot(dx, dy));
  thumb.value = `translate(${34 * dx / radius}px, ${34 * dy / radius}px)`;
  emit('move', dx / radius, -dy / radius);
}

function stop(event: PointerEvent) {
  if (event.pointerId === lookId) lookId = null;
  if (event.pointerId === stickId) {
    stickId = null;
    thumb.value = '';
    emit('move', 0, 0);
  }
}
</script>

<template>
  <div class="hud-layer walk" @contextmenu.prevent @lostpointercapture="stop" @pointercancel="stop">
    <div class="view" @pointerdown="beginLook" @pointermove="look"></div>
    <button class="back" type="button" aria-label="Zurück zum Diorama" @click="emit('exit')">
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
        <path d="M17 10H3m6-6-6 6 6 6" fill="none" stroke="currentColor"
          stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      Diorama <kbd>Esc</kbd>
    </button>
    <button class="view-mode" type="button" @mousedown.prevent @click="emit('view')"
      :title="thirdPerson ? 'Zurück in die eigenen Augen (V)' : 'Von hinten zusehen (V)'">
      {{ thirdPerson ? '3. Person' : '1. Person' }} <kbd>V</kbd>
    </button>
    <div v-if="eye" class="eye">
      <span class="eye-dot" aria-hidden="true"></span>
      <span class="eye-text" aria-live="polite"><strong>{{ eye.name }}</strong> {{ eye.activity }}</span>
      <button type="button" class="free" title="Allein weitergehen (W A S D)" @click="emit('free')">
        Selbst gehen
      </button>
    </div>
    <div v-if="ride?.riding" class="eye ride-bar">
      <span class="eye-dot" aria-hidden="true"></span>
      <span class="eye-text"><strong>{{ ride.label }}</strong>
        {{ ride.canLeave ? 'Die Gondel ist unten.' : 'Die Gondel steigt über Haven.' }}</span>
      <button type="button" class="free" :disabled="!ride.canLeave" @mousedown.prevent
        :title="ride.canLeave ? 'Aussteigen (E)' : 'Aussteigen geht, sobald die Gondel unten ist'"
        @click="emit('ride')">
        Aussteigen <kbd>E</kbd>
      </button>
    </div>
    <button v-else-if="ride && !eye" type="button" class="board" @mousedown.prevent @click="emit('ride')">
      <kbd>E</kbd> Einsteigen · {{ ride.label }}
    </button>
    <div v-if="ride?.riding" key="ride-hint" class="hint">
      <span class="keys"><b>Ziehen</b> oder <b>← ↑ ↓ →</b> Umsehen</span>
      <span class="keys"><b>E</b> Aussteigen, wenn unten</span>
      <span class="touch">Zum Umsehen wischen</span>
    </div>
    <div v-else-if="eye" key="eye-hint" class="hint">
      <span class="keys"><b>Ziehen</b> oder <b>← ↑ ↓ →</b> Umsehen</span>
      <span class="keys"><b>W A S D</b> Selbst gehen</span>
      <span class="touch">Zum Umsehen wischen</span>
    </div>
    <div v-else key="walk-hint" class="hint">
      <span class="keys"><b>W A S D</b> Gehen</span>
      <span class="keys"><b>Shift</b> Schneller</span>
      <span class="keys"><b>Leertaste</b> Springen</span>
      <span class="keys"><b>V</b> Ansicht</span>
      <span class="keys"><b>Ziehen</b> oder <b>← ↑ ↓ →</b> Umsehen</span>
      <span class="touch">Links gehen · Zum Umsehen wischen</span>
    </div>
    <div v-show="!eye && !ride?.riding" class="stick" @pointerdown="beginMove" @pointermove="move">
      <div :style="{ transform: thumb }"></div>
    </div>
    <button v-show="!eye && !ride?.riding" class="jump" type="button" aria-label="Springen"
      @pointerdown.stop.prevent="emit('jump')" @pointerup.stop @pointermove.stop>
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
        <path d="M10 16V4m-5 5 5-5 5 5" fill="none" stroke="currentColor"
          stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.walk { pointer-events: auto; touch-action: none; }
.view { position: absolute; inset: 0; cursor: grab; }
.view:active { cursor: grabbing; }
.back, .hint, .eye, .board, .view-mode {
  position: absolute;
  display: flex;
  align-items: center;
  background: var(--hud-glass);
  border: 1px solid var(--hud-glass-edge);
  box-shadow: var(--hud-glass-shadow);
  backdrop-filter: blur(12px);
  border-radius: 14px;
  color: #f5efff;
  font: 500 0.8rem 'Segoe UI', system-ui, sans-serif;
}
.back {
  top: calc(16px + env(safe-area-inset-top));
  left: calc(16px + env(safe-area-inset-left));
  gap: 9px;
  padding: 9px 13px;
  cursor: pointer;
}
.back:hover, .back:focus-visible, .view-mode:hover, .view-mode:focus-visible { border-color: #ffcdac; }
.view-mode {
  top: calc(16px + env(safe-area-inset-top));
  right: calc(16px + env(safe-area-inset-right));
  gap: 8px;
  padding: 9px 13px;
  cursor: pointer;
}
.eye {
  top: calc(16px + env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  gap: 10px;
  max-width: min(560px, calc(100vw - 300px));
  padding: 6px 6px 6px 14px;
  font-weight: 400;
}
.eye-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ffd2ec;
  box-shadow: 0 0 8px #ffd2ecb0;
}
.eye-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #e9e0fa; }
.eye-text strong { color: #fff6fb; font-weight: 600; margin-right: 4px; }
.free {
  flex: none;
  padding: 5px 11px;
  border-radius: 10px;
  border: 1px solid #ffffff40;
  background: #ffffff14;
  color: #ffe2d2;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
.free:hover:not(:disabled), .free:focus-visible { border-color: #ffcdac; }
.free:disabled { opacity: 0.5; cursor: default; }
.free kbd { margin-left: 4px; }
.board {
  left: 50%;
  bottom: calc(76px + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  gap: 8px;
  padding: 8px 14px;
  cursor: pointer;
  animation: rise 0.35s ease-out;
}
.board:hover, .board:focus-visible { border-color: #ffcdac; }
@keyframes rise { from { opacity: 0; transform: translate(-50%, 6px); } }
kbd { font: inherit; font-size: 0.72rem; color: #f9d6c6; border: 1px solid #ffffff50; padding: 1px 5px; border-radius: 5px; }
.hint {
  left: 50%;
  bottom: calc(20px + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  gap: 18px;
  padding: 10px 18px;
  pointer-events: none;
  white-space: nowrap;
  animation: soften 1s 7s forwards;
}
@keyframes soften { to { opacity: 0; } }
.hint b { color: #ffd1b6; margin-right: 3px; }
.touch, .stick, .jump { display: none; }
@media (any-pointer: coarse) {
  .keys, kbd { display: none; }
  .touch { display: inline; }
  .hint { bottom: auto; top: calc(66px + env(safe-area-inset-top)); }
  .stick {
    position: absolute;
    left: calc(22px + env(safe-area-inset-left));
    bottom: calc(22px + env(safe-area-inset-bottom));
    display: grid;
    place-items: center;
    width: 108px;
    height: 108px;
    border-radius: 50%;
    background: #291d4940;
    border: 1px solid #ffffff75;
  }
  .jump {
    position: absolute;
    right: calc(26px + env(safe-area-inset-right));
    bottom: calc(34px + env(safe-area-inset-bottom));
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: var(--hud-glass);
    border: 1px solid var(--hud-glass-edge);
    box-shadow: var(--hud-glass-shadow);
    backdrop-filter: blur(12px);
    color: #f5efff;
    opacity: 0.8;
    touch-action: none;
  }
  .jump:active { border-color: #ffcdac; opacity: 1; }
  .stick div {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: #ffddc6b8;
    box-shadow: 0 2px 10px #24193950;
  }
}
@media (max-width: 470px) {
  .hint { flex-direction: column; gap: 4px; }
  .eye { top: calc(62px + env(safe-area-inset-top)); max-width: calc(100vw - 32px); }
  .eye + .hint { top: calc(112px + env(safe-area-inset-top)); }
}
</style>

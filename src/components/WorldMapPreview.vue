<script setup lang="ts">
import { ref, watchEffect } from 'vue';
import { GRID_SIZE, HALF_GRID } from '../state/worldState';
import { generateWorldMasks, isNaturalWaterAt, normalizeGeneratorSettings, presetTerraceAt,
  type WorldGeneratorSettings, type WorldPresetId } from '../state/worldPresets';

const props = defineProps<{ preset: WorldPresetId; settings?: WorldGeneratorSettings }>();
const canvas = ref<HTMLCanvasElement | null>(null);

watchEffect(() => {
  const context = canvas.value?.getContext('2d');
  if (!context) return;
  const { width, height } = context.canvas;
  const image = context.createImageData(width, height);
  const generated = props.preset === 'custom' ? generateWorldMasks(normalizeGeneratorSettings(props.settings), GRID_SIZE) : null;
  const cell = (x: number, z: number) => {
    const gx = Math.floor(x + HALF_GRID), gz = Math.floor(z + HALF_GRID);
    return gx >= 0 && gx < GRID_SIZE && gz >= 0 && gz < GRID_SIZE ? gz * GRID_SIZE + gx : -1;
  };
  const waterAt = (x: number, z: number) => generated ? Boolean(generated.waterMask[cell(x, z)]) : isNaturalWaterAt(x, z, props.preset);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const x = (px / width - 0.5) * 44;
      const z = (py / height - 0.5) * 44;
      const wet = waterAt(x, z);
      const shore = !wet && (waterAt(x + 0.5, z) || waterAt(x, z + 0.5));
      const level = generated ? generated.levelMask[cell(x, z)] ?? 0 : presetTerraceAt(x, z, props.preset);
      const grain = 3 * (Math.sin(x * 7.31 + z * 9.83) + Math.cos(x * 3.2 - z * 4.2));
      const edge = Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - 16);
      const color = wet ? [71, 126, 158] : shore ? [188, 180, 138]
        : props.preset === 'mountains' && edge > 2.8 ? [126, 113, 141]
        : [107 + level * 17, 137 - level * 5, 107 + level * 6];
      const index = (py * width + px) * 4;
      for (let channel = 0; channel < 3; channel++) image.data[index + channel] = color[channel] + grain;
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
});
</script>

<template>
  <canvas ref="canvas" width="160" height="100" aria-hidden="true" />
</template>

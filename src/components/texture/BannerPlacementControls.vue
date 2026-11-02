<script setup lang="ts">
import { computed } from 'vue'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import type { Anchor } from '@/types/index'

const ANCHORS: Anchor[] = [0, 0.5, 1]
const ANCHOR_NAMES = ['top', 'middle', 'bottom']
const SIDE_NAMES = ['left', 'centre', 'right']
const MIN_SCALE = 10
const MAX_SCALE = 200
const SCALE_STEP = 5

const { settings, updateSettings } = useBannerLibrary()

// Stretch fills the whole texture, so there is nothing to place.
const isPlaceable = computed(() => settings.value.fit !== 'stretch')

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

function isAnchored(x: Anchor, y: Anchor) {
  return settings.value.alignX === x && settings.value.alignY === y
}

function nameOf(x: number, y: number) {
  return `${ANCHOR_NAMES[y]} ${SIDE_NAMES[x]}`
}

function handleScaleInput(e: Event) {
  save({ scalePercent: Number((e.target as HTMLInputElement).value) })
}

defineExpose({
  ANCHORS,
  MIN_SCALE,
  MAX_SCALE,
  settings,
  isPlaceable,
  save,
  isAnchored,
  nameOf,
  handleScaleInput,
})
</script>

<template>
  <div class="flex items-center gap-3" :class="isPlaceable ? '' : 'opacity-50'">
    <span>Position</span>
    <div class="grid grid-cols-3 gap-0.5" role="group" aria-label="Position">
      <template v-for="(y, row) in ANCHORS" :key="y">
        <button
          v-for="(x, col) in ANCHORS"
          :key="`${x}-${y}`"
          type="button"
          :disabled="!isPlaceable"
          :title="nameOf(col, row)"
          :aria-label="nameOf(col, row)"
          :aria-pressed="isAnchored(x, y)"
          class="w-4 h-4 rounded-sm border"
          :class="isAnchored(x, y) ? 'bg-primary border-primary' : 'hover:border-primary'"
          @click="save({ alignX: x, alignY: y })"
        />
      </template>
    </div>
    <label class="flex items-center gap-2">
      Size
      <input
        type="range"
        :min="MIN_SCALE"
        :max="MAX_SCALE"
        :step="SCALE_STEP"
        :value="settings.scalePercent"
        :disabled="!isPlaceable"
        aria-label="Banner size"
        @input="handleScaleInput"
      />
      <span class="w-9 tabular-nums">{{ settings.scalePercent }}%</span>
    </label>
  </div>
</template>

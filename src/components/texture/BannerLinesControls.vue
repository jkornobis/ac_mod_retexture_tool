<script setup lang="ts">
import { computed } from 'vue'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import type { LineStyle } from '@/types/index'

const LINE_OPTIONS: { value: Exclude<LineStyle, 'none'>; label: string; hint: string }[] = [
  {
    value: 'ribbon',
    label: 'Ribbon',
    hint: 'Fine lines in one twisting ribbon, raised like a relief',
  },
  { value: 'streams', label: 'Streams', hint: 'Fine lines in gentle waves across the whole flag' },
  { value: 'crossing', label: 'Crossing', hint: 'Fine lines in two crossing ribbons' },
]
const MIN_COUNT = 6
const MAX_COUNT = 120
const MAX_SHIFT = 50
const DEFAULT_COUNT = 48

const { settings, updateSettings } = useBannerLibrary()

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

function handleToggle(e: Event) {
  save({ lines: (e.target as HTMLInputElement).checked ? 'ribbon' : 'none' })
}

function handleCount(e: Event) {
  save({ linesCount: Number((e.target as HTMLInputElement).value) })
}

const shiftText = computed(() => {
  const shift = settings.value.linesShift ?? 0
  if (shift === 0) return 'Mid'
  return `${Math.abs(shift)}% ${shift < 0 ? 'up' : 'down'}`
})

function handleShift(e: Event) {
  save({ linesShift: Number((e.target as HTMLInputElement).value) })
}

defineExpose({
  LINE_OPTIONS,
  MIN_COUNT,
  MAX_COUNT,
  MAX_SHIFT,
  DEFAULT_COUNT,
  settings,
  save,
  handleToggle,
  handleCount,
  handleShift,
  shiftText,
})
</script>

<template>
  <div class="space-y-1 border-t pt-2" role="group" aria-label="Fine lines">
    <label class="flex items-center gap-2 cursor-pointer">
      <input type="checkbox" :checked="settings.lines !== 'none'" @change="handleToggle" />
      Fine lines in the background
    </label>
    <template v-if="settings.lines !== 'none'">
      <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Line style">
        <span class="mr-1">Style</span>
        <button
          v-for="option in LINE_OPTIONS"
          :key="option.value"
          type="button"
          :title="option.hint"
          :aria-pressed="settings.lines === option.value"
          class="px-2 py-0.5 rounded border"
          :class="settings.lines === option.value ? 'bg-primary text-primary-foreground border-primary' : 'hover:border-primary'"
          @click="save({ lines: option.value })"
        >
          {{ option.label }}
        </button>
      </div>
      <label class="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem_4.5rem] items-center gap-2">
        <span>Fewer</span>
        <input
          type="range"
          :min="MIN_COUNT"
          :max="MAX_COUNT"
          step="2"
          class="flex-1"
          aria-label="How many lines"
          :value="settings.linesCount ?? DEFAULT_COUNT"
          :aria-valuetext="`${settings.linesCount ?? DEFAULT_COUNT} lines`"
          @input="handleCount"
        />
        <span>More</span>
        <output class="text-right tabular-nums whitespace-nowrap" aria-hidden="true">{{ settings.linesCount ?? DEFAULT_COUNT }}</output>
      </label>
      <label class="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem_4.5rem] items-center gap-2">
        <span>Up</span>
        <input
          type="range"
          :min="-MAX_SHIFT"
          :max="MAX_SHIFT"
          step="5"
          class="flex-1"
          aria-label="Move the lines up or down"
          :value="settings.linesShift ?? 0"
          :aria-valuetext="shiftText"
          @input="handleShift"
        />
        <span>Down</span>
        <output class="text-right tabular-nums whitespace-nowrap" aria-hidden="true">{{ shiftText }}</output>
      </label>
    </template>
  </div>
</template>

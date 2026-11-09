<script setup lang="ts">
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import type { PatternStyle } from '@/types/index'

const PATTERNS: { value: PatternStyle; label: string; hint: string }[] = [
  { value: 'stripes', label: 'Stripes', hint: 'Bands running up and down' },
  { value: 'diagonal', label: 'Diagonal', hint: 'Bands running across the corner' },
  { value: 'checker', label: 'Checker', hint: 'Squares, like a chequered flag' },
]
const MIN_CELLS = 2
const MAX_CELLS = 32

const { settings, updateSettings } = useBannerLibrary()

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

function handleFirstColour(e: Event) {
  save({ backdrop: (e.target as HTMLInputElement).value })
}

function handleSecondColour(e: Event) {
  save({ patternColor: (e.target as HTMLInputElement).value })
}

function handleCells(e: Event) {
  save({ patternCells: Number((e.target as HTMLInputElement).value) })
}

defineExpose({
  PATTERNS,
  MIN_CELLS,
  MAX_CELLS,
  settings,
  save,
  handleFirstColour,
  handleSecondColour,
  handleCells,
})
</script>

<template>
  <div class="space-y-2" role="group" aria-label="Pattern">
    <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Pattern style">
      <span class="mr-1">Style</span>
      <button
        v-for="option in PATTERNS"
        :key="option.value"
        type="button"
        :title="option.hint"
        :aria-pressed="settings.pattern === option.value"
        class="px-2 py-0.5 rounded border"
        :class="settings.pattern === option.value ? 'bg-primary text-primary-foreground border-primary' : 'hover:border-primary'"
        @click="save({ pattern: option.value })"
      >
        {{ option.label }}
      </button>
    </div>
    <div class="flex items-center gap-3">
      <label class="flex items-center gap-1">
        Colour 1
        <input
          type="color"
          :value="settings.backdrop"
          aria-label="First pattern colour"
          class="w-7 h-7 p-0 border rounded cursor-pointer bg-transparent"
          @input="handleFirstColour"
        />
      </label>
      <label class="flex items-center gap-1">
        Colour 2
        <input
          type="color"
          :value="settings.patternColor"
          aria-label="Second pattern colour"
          class="w-7 h-7 p-0 border rounded cursor-pointer bg-transparent"
          @input="handleSecondColour"
        />
      </label>
    </div>
    <label class="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem_4.5rem] items-center gap-2">
      <span>Few</span>
      <input
        type="range"
        :min="MIN_CELLS"
        :max="MAX_CELLS"
        step="1"
        class="flex-1"
        aria-label="How many bands"
        :value="settings.patternCells"
        :aria-valuetext="`${settings.patternCells} across`"
        @input="handleCells"
      />
      <span>Many</span>
      <output class="text-right tabular-nums whitespace-nowrap" aria-hidden="true">{{ settings.patternCells }}</output>
    </label>
  </div>
</template>

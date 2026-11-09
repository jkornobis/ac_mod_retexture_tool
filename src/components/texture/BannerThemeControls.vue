<script setup lang="ts">
import { computed } from 'vue'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerLinesControls from './BannerLinesControls.vue'
import BannerPatternControls from './BannerPatternControls.vue'

const BACKDROP_PRESETS = [
  { label: 'White', color: '#ffffff', swatch: 'bg-white' },
  { label: 'Black', color: '#000000', swatch: 'bg-black' },
]

const TABS = [
  { value: 'colour', label: 'Colour', using: 'Using one plain colour.' },
  { value: 'pattern', label: 'Pattern', using: 'Using a pattern of two colours.' },
] as const

const { settings, updateSettings } = useBannerLibrary()

const current = computed(() => TABS.find((tab) => tab.value === settings.value.theme) ?? TABS[0])

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

function pickColour(color: string) {
  save({ backdrop: color, theme: 'colour' })
}

function handleColorInput(e: Event) {
  pickColour((e.target as HTMLInputElement).value)
}

defineExpose({
  BannerLinesControls,
  BannerPatternControls,
  BACKDROP_PRESETS,
  TABS,
  settings,
  current,
  save,
  pickColour,
  handleColorInput,
})
</script>

<template>
  <div class="space-y-2">
    <div class="flex gap-1" role="tablist" aria-label="Background">
      <button
        v-for="tab in TABS"
        :key="tab.value"
        type="button"
        role="tab"
        :aria-selected="settings.theme === tab.value"
        class="px-3 py-1 rounded border"
        :class="settings.theme === tab.value ? 'bg-primary text-primary-foreground border-primary' : 'opacity-60 border-dashed hover:opacity-100'"
        @click="save({ theme: tab.value })"
      >
        {{ tab.label }}
      </button>
    </div>
    <p class="text-[10.5px]">{{ current.using }} Switching tabs keeps the other.</p>

    <div v-if="settings.theme === 'colour'" class="flex items-center gap-2" role="tabpanel">
      <button
        v-for="preset in BACKDROP_PRESETS"
        :key="preset.color"
        type="button"
        :title="preset.label"
        :aria-label="preset.label"
        :aria-pressed="settings.backdrop === preset.color"
        data-swatch
        class="w-6 h-6 rounded border"
        :class="[preset.swatch, settings.backdrop === preset.color ? 'ring-2 ring-primary' : '']"
        @click="pickColour(preset.color)"
      />
      <input
        type="color"
        :value="settings.backdrop"
        title="Pick any colour"
        aria-label="Custom background colour"
        class="w-7 h-7 p-0 border rounded cursor-pointer bg-transparent"
        @input="handleColorInput"
      />
    </div>
    <div v-else role="tabpanel">
      <BannerPatternControls />
    </div>
    <BannerLinesControls />
  </div>
</template>

<script setup lang="ts">
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import type { FitMode } from '@/types/index'
import BannerBlendControls from './BannerBlendControls.vue'
import BannerBackgroundControls from './BannerBackgroundControls.vue'
import BannerPlacementControls from './BannerPlacementControls.vue'

const FIT_OPTIONS: { value: FitMode; label: string; hint: string }[] = [
  { value: 'stretch', label: 'Stretch', hint: 'Squeeze the banner to the texture shape' },
  {
    value: 'contain',
    label: 'Fit inside',
    hint: 'Keep the banner shape, fill the rest with the background',
  },
  { value: 'cover', label: 'Fill', hint: 'Keep the banner shape, trim what overflows' },
]

const BACKDROP_PRESETS = [
  { label: 'White', color: '#ffffff', swatch: 'bg-white' },
  { label: 'Black', color: '#000000', swatch: 'bg-black' },
]

const { settings, updateSettings } = useBannerLibrary()

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

function handleColorInput(e: Event) {
  save({ backdrop: (e.target as HTMLInputElement).value })
}

function handleTransparencyChange(e: Event) {
  save({ keepStockTransparency: (e.target as HTMLInputElement).checked })
}

defineExpose({
  BannerBackgroundControls,
  BannerBlendControls,
  BannerPlacementControls,
  FIT_OPTIONS,
  BACKDROP_PRESETS,
  settings,
  save,
  handleColorInput,
  handleTransparencyChange,
})
</script>

<template>
  <div class="space-y-2 text-[11px] text-muted-foreground">
    <div class="flex items-center gap-1" role="group" aria-label="Fit">
      <span class="mr-1">Fit</span>
      <button
        v-for="option in FIT_OPTIONS"
        :key="option.value"
        type="button"
        :title="option.hint"
        :aria-pressed="settings.fit === option.value"
        class="px-2 py-0.5 rounded border"
        :class="settings.fit === option.value ? 'bg-primary text-primary-foreground border-primary' : 'hover:border-primary'"
        @click="save({ fit: option.value })"
      >
        {{ option.label }}
      </button>
    </div>

    <BannerPlacementControls />
    <BannerBackgroundControls />
    <BannerBlendControls />

    <div class="flex items-center gap-2">
      <span>Background</span>
      <button
        v-for="preset in BACKDROP_PRESETS"
        :key="preset.color"
        type="button"
        :title="preset.label"
        :aria-label="preset.label"
        :aria-pressed="settings.backdrop === preset.color"
        class="w-5 h-5 rounded border"
        :class="[preset.swatch, settings.backdrop === preset.color ? 'ring-2 ring-primary' : '']"
        @click="save({ backdrop: preset.color })"
      />
      <input
        type="color"
        :value="settings.backdrop"
        title="Custom colour"
        aria-label="Custom background colour"
        class="w-6 h-6 p-0 border rounded cursor-pointer bg-transparent"
        @input="handleColorInput"
      />
    </div>

    <label class="flex items-center gap-2 cursor-pointer">
      <input type="checkbox" :checked="settings.keepStockTransparency" @change="handleTransparencyChange" />
      Keep the original texture's transparency
    </label>
  </div>
</template>

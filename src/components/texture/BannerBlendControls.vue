<script setup lang="ts">
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import type { BlendMode } from '@/types/index'

const BLEND_OPTIONS: { value: BlendMode; label: string; hint: string }[] = [
  { value: 'normal', label: 'Cover', hint: 'The banner covers the background' },
  {
    value: 'multiply',
    label: 'Drop white',
    hint: 'White around the logo disappears and the background shows through',
  },
  {
    value: 'screen',
    label: 'Drop black',
    hint: 'Black around the logo disappears and the background shows through',
  },
]

const { settings, updateSettings } = useBannerLibrary()

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

defineExpose({ BLEND_OPTIONS, settings, save })
</script>

<template>
  <div class="flex items-center gap-1" role="group" aria-label="Blend">
    <span class="mr-1">Blend</span>
    <button
      v-for="option in BLEND_OPTIONS"
      :key="option.value"
      type="button"
      :title="option.hint"
      :aria-pressed="settings.blend === option.value"
      class="px-2 py-0.5 rounded border"
      :class="settings.blend === option.value ? 'bg-primary text-primary-foreground border-primary' : 'hover:border-primary'"
      @click="save({ blend: option.value })"
    >
      {{ option.label }}
    </button>
  </div>
</template>

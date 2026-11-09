<script setup lang="ts">
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import type { LogoColor } from '@/types/index'

const COLOR_OPTIONS: { value: LogoColor; label: string; hint: string }[] = [
  { value: 'original', label: 'As drawn', hint: 'Keep the logo colours' },
  { value: 'inverted', label: 'Inverted', hint: 'Flip every colour, so a dark logo turns light' },
  { value: 'white', label: 'White', hint: 'A white version of the logo, whatever its colours' },
]

const { settings, updateSettings } = useBannerLibrary()

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

defineExpose({ COLOR_OPTIONS, settings, save })
</script>

<template>
  <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Logo colour">
    <span class="mr-1">Colour</span>
    <button
      v-for="option in COLOR_OPTIONS"
      :key="option.value"
      type="button"
      :title="option.hint"
      :aria-pressed="settings.logoColor === option.value"
      class="px-2 py-0.5 rounded border"
      :class="settings.logoColor === option.value ? 'bg-primary text-primary-foreground border-primary' : 'hover:border-primary'"
      @click="save({ logoColor: option.value })"
    >
      {{ option.label }}
    </button>
  </div>
</template>

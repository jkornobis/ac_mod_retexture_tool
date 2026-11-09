<script setup lang="ts">
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import type { LogoTurn } from '@/types/index'

const TURN_OPTIONS: { value: LogoTurn; label: string; hint: string }[] = [
  {
    value: 'auto',
    label: 'Auto',
    hint: 'A tall logo ends up upright on a turned flag; a wide one reads along it',
  },
  { value: 'off', label: 'As it is', hint: 'Do not turn the logo' },
  { value: 'rotate', label: 'Turn 90°', hint: 'Turn the logo a quarter clockwise' },
]

const { settings, updateSettings } = useBannerLibrary()

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

defineExpose({ TURN_OPTIONS, settings, save })
</script>

<template>
  <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Logo direction">
    <span class="mr-1">Direction</span>
    <button
      v-for="option in TURN_OPTIONS"
      :key="option.value"
      type="button"
      :title="option.hint"
      :aria-pressed="(settings.logoTurn ?? 'auto') === option.value"
      class="px-2 py-0.5 rounded border"
      :class="(settings.logoTurn ?? 'auto') === option.value ? 'bg-primary text-primary-foreground border-primary' : 'hover:border-primary'"
      @click="save({ logoTurn: option.value })"
    >
      {{ option.label }}
    </button>
  </div>
</template>

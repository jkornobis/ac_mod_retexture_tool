<script setup lang="ts">
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import type { Turn } from '@/types/index'

defineProps<{ isTall: boolean }>()

const TURN_OPTIONS: { value: Turn; label: string; hint: string }[] = [
  { value: 'none', label: 'Off', hint: 'Work on the tall texture as it is' },
  {
    value: 'cw',
    label: 'Turn right',
    hint: 'Lay it flat, then turn the result a quarter to the right',
  },
  {
    value: 'ccw',
    label: 'Turn left',
    hint: 'Lay it flat, then turn the result a quarter to the left',
  },
]

const { settings, updateSettings } = useBannerLibrary()

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

function handleTransparencyChange(e: Event) {
  save({ keepStockTransparency: (e.target as HTMLInputElement).checked })
}

defineExpose({ TURN_OPTIONS, settings, save, handleTransparencyChange })
</script>

<template>
  <div class="divide-y text-[11px] text-muted-foreground">
    <section class="space-y-1 pb-3" aria-label="Tall textures">
      <h4 class="text-xs font-medium text-foreground">Tall textures</h4>
      <p v-if="isTall">
        A vertical flag is laid flat while you work, so the logo reads along it, then turned back.
      </p>
      <p v-else>This texture is not tall, so there is nothing to turn.</p>
      <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Turn">
        <button
          v-for="option in TURN_OPTIONS"
          :key="option.value"
          type="button"
          :title="option.hint"
          :disabled="!isTall"
          :aria-pressed="settings.turn === option.value"
          class="px-2 py-0.5 rounded border"
          :class="[
            settings.turn === option.value ? 'bg-primary text-primary-foreground border-primary' : 'hover:border-primary',
            isTall ? '' : 'opacity-50',
          ]"
          @click="save({ turn: option.value })"
        >
          {{ option.label }}
        </button>
      </div>
    </section>

    <section class="space-y-1 pt-3" aria-label="Transparency">
      <h4 class="text-xs font-medium text-foreground">Transparency</h4>
      <label class="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" :checked="settings.keepStockTransparency" @change="handleTransparencyChange" />
        Keep the original texture's transparency
      </label>
    </section>
  </div>
</template>

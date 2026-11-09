<script setup lang="ts">
import { computed } from 'vue'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import type { ClothStyle } from '@/types/index'

const CLOTH_OPTIONS: { value: ClothStyle; label: string; hint: string }[] = [
  { value: 'satin', label: 'Satin', hint: 'Broad, soft sweeps, like satin laid out' },
  { value: 'flutter', label: 'Flutter', hint: 'A flag in the wind: ridges grow from the pole' },
  { value: 'diagonal', label: 'Diagonal', hint: 'Folds running across the corner' },
]

const { settings, updateSettings } = useBannerLibrary()

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

function handleCloth(e: Event) {
  const on = (e.target as HTMLInputElement).checked
  // A logo that fills the banner would hide flat-lying folds, so they cross it from the start.
  save(on ? { clothOn: true, foldsOverLogo: true } : { clothOn: false })
}

function handleWindy(e: Event) {
  save({ clothWindy: Number((e.target as HTMLInputElement).value) })
}

function handleZoom(e: Event) {
  save({ clothZoom: Number((e.target as HTMLInputElement).value) })
}

function handleStretch(e: Event) {
  save({ clothStretch: Number((e.target as HTMLInputElement).value) })
}

const stretchText = computed(() => {
  const stretch = settings.value.clothStretch ?? 0
  if (stretch === 0) return 'Even'
  return `${Math.abs(stretch)}% ${stretch < 0 ? 'tall' : 'wide'}`
})

function handleOverLogo(e: Event) {
  save({ foldsOverLogo: (e.target as HTMLInputElement).checked })
}

defineExpose({
  CLOTH_OPTIONS,
  settings,
  save,
  handleCloth,
  handleWindy,
  handleZoom,
  handleStretch,
  stretchText,
  handleOverLogo,
})
</script>

<template>
  <div class="space-y-3" role="group" aria-label="Cloth">
    <label class="flex items-center gap-2 cursor-pointer">
      <input type="checkbox" :checked="settings.clothOn" @change="handleCloth" />
      Cloth folds, like a flag in the wind
    </label>

    <div class="space-y-1 border-t pt-2" :class="settings.clothOn ? '' : 'opacity-50'">
      <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Fold type">
        <span class="mr-1">Type</span>
        <button
          v-for="option in CLOTH_OPTIONS"
          :key="option.value"
          type="button"
          :title="option.hint"
          :disabled="!settings.clothOn"
          :aria-pressed="settings.clothStyle === option.value"
          class="px-2 py-0.5 rounded border"
          :class="settings.clothStyle === option.value ? 'bg-primary text-primary-foreground border-primary' : 'hover:border-primary'"
          @click="save({ clothStyle: option.value })"
        >
          {{ option.label }}
        </button>
      </div>
      <label class="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem_4.5rem] items-center gap-2">
        <span>Soft</span>
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          class="flex-1"
          aria-label="How windy"
          :value="settings.clothWindy"
          :aria-valuetext="`${settings.clothWindy}% windy`"
          :disabled="!settings.clothOn"
          @input="handleWindy"
        />
        <span>Windy</span>
        <output class="text-right tabular-nums whitespace-nowrap" aria-hidden="true">{{ settings.clothWindy }}</output>
      </label>
      <label class="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem_4.5rem] items-center gap-2">
        <span>Fine</span>
        <input
          type="range"
          min="50"
          max="300"
          step="10"
          class="flex-1"
          aria-label="Zoom on the folds"
          :value="settings.clothZoom ?? 100"
          :aria-valuetext="`${settings.clothZoom ?? 100}% zoom`"
          :disabled="!settings.clothOn"
          @input="handleZoom"
        />
        <span>Broad</span>
        <output class="text-right tabular-nums whitespace-nowrap" aria-hidden="true">{{ (settings.clothZoom ?? 100) + '%' }}</output>
      </label>
      <label class="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem_4.5rem] items-center gap-2">
        <span>Tall</span>
        <input
          type="range"
          min="-100"
          max="100"
          step="10"
          class="flex-1"
          aria-label="Stretch the folds"
          :value="settings.clothStretch ?? 0"
          :aria-valuetext="stretchText"
          :disabled="!settings.clothOn"
          @input="handleStretch"
        />
        <span>Wide</span>
        <output class="text-right tabular-nums whitespace-nowrap" aria-hidden="true">{{ stretchText }}</output>
      </label>
    </div>

    <label v-if="settings.clothOn" class="flex items-center gap-2 border-t pt-2 cursor-pointer">
      <input type="checkbox" :checked="settings.foldsOverLogo" @change="handleOverLogo" />
      Folds cross the logo (untick to keep the logo flat)
    </label>
  </div>
</template>

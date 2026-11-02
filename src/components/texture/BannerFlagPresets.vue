<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import { listFlagPresets, previewReplacementImage } from '@/lib/tauri'
import type { FlagPreset } from '@/types/index'

const { settings, updateSettings } = useBannerLibrary()

const presets = ref<FlagPreset[]>([])
const thumbnails = ref<Record<string, string>>({})

function select(preset: FlagPreset) {
  updateSettings({ backgroundPath: preset.path }).catch((err) =>
    console.error('Failed to save banner settings:', err),
  )
}

onMounted(async () => {
  try {
    presets.value = await listFlagPresets()
  } catch (err) {
    console.warn('Could not list the flag backgrounds:', err)
    return
  }
  for (const preset of presets.value) {
    try {
      const url = await previewReplacementImage(preset.path)
      thumbnails.value = { ...thumbnails.value, [preset.path]: url }
    } catch (err) {
      console.warn(`No thumbnail for ${preset.name}:`, err)
    }
  }
})

defineExpose({ settings, presets, thumbnails, select })
</script>

<template>
  <div v-if="presets.length" class="flex flex-wrap gap-1" role="group" aria-label="Flag backgrounds">
    <button
      v-for="preset in presets"
      :key="preset.path"
      type="button"
      :title="preset.name"
      :aria-label="preset.name"
      :aria-pressed="settings.backgroundPath === preset.path"
      class="w-10 h-5 rounded-sm border overflow-hidden bg-muted"
      :class="settings.backgroundPath === preset.path ? 'ring-2 ring-primary' : 'hover:border-primary'"
      @click="select(preset)"
    >
      <img
        v-if="thumbnails[preset.path]"
        :src="thumbnails[preset.path]"
        alt=""
        class="w-full h-full object-cover"
      />
    </button>
  </div>
</template>

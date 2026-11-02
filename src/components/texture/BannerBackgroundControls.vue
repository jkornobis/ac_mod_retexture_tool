<script setup lang="ts">
import { open as openFileDialog } from '@tauri-apps/plugin-dialog'
import { computed } from 'vue'
import BannerFlagPresets from './BannerFlagPresets.vue'
import { useBannerLibrary } from '@/composables/useBannerLibrary'

const IMAGE_FILTER = [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]

const { settings, updateSettings } = useBannerLibrary()

const fileName = computed(() => settings.value.backgroundPath?.split(/[\/]/).pop())

function save(change: Parameters<typeof updateSettings>[0]) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

async function handleChoose() {
  const path = await openFileDialog({ multiple: false, filters: IMAGE_FILTER })
  if (path && !Array.isArray(path)) save({ backgroundPath: path })
}

defineExpose({ BannerFlagPresets, settings, fileName, save, handleChoose })
</script>

<template>
  <div class="space-y-1">
  <BannerFlagPresets />
  <div class="flex items-center gap-2">
    <span>Background image</span>
    <button type="button" class="px-2 py-0.5 rounded border hover:border-primary" @click="handleChoose">
      {{ fileName ? 'Change' : 'Choose a flag or texture' }}
    </button>
    <template v-if="fileName">
      <span class="truncate max-w-40" :title="settings.backgroundPath ?? ''">{{ fileName }}</span>
      <button
        type="button"
        class="px-2 py-0.5 rounded border hover:border-primary"
        @click="save({ backgroundPath: null })"
      >
        Remove
      </button>
    </template>
  </div>
  </div>
</template>

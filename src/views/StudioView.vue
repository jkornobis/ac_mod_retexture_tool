<script setup lang="ts">
import { computed, ref } from 'vue'
import BannerPickerDialog from '@/components/texture/BannerPickerDialog.vue'
import { Button } from '@/components/ui/button'
import { useAppView } from '@/composables/useAppView'
import type { Texture } from '@/types/index'

const { trip, returnToTexture, finishSave } = useAppView()

// Opened from a texture, the Studio starts at that texture's size.
const size = ref(
  trip.value
    ? { width: trip.value.width, height: trip.value.height }
    : { width: 2048, height: 256 },
)

// The Studio has no texture of its own; this stands in for one so a banner can be drawn at a size.
const texture = computed<Texture>(() => ({
  id: 'studio',
  name: 'a new banner',
  path: '',
  source: 'kn5',
  category: 'preview',
  width: size.value.width,
  height: size.value.height,
  format: '',
  previewUrl: '',
  isDecoded: true,
}))

defineExpose({ size, texture, BannerPickerDialog, Button, trip, returnToTexture, finishSave })
</script>

<template>
  <main class="flex h-full min-h-0 flex-col overflow-hidden" aria-label="Banner Studio">
    <div
      v-if="trip"
      class="studio-trip mx-4 mt-2 flex flex-wrap items-center gap-3 rounded-md border px-3 py-1.5 text-xs"
      role="status"
    >
      <p>
        Making a banner for {{ trip.textureName }} ({{ trip.width }}×{{ trip.height }}). Saving it takes
        you straight back to the texture.
      </p>
      <span class="flex-1" />
      <Button size="sm" class="studio-return" variant="outline" @click="returnToTexture()">
        Back to the texture
      </Button>
    </div>
    <BannerPickerDialog
      class="min-h-0 flex-1"
      :textures="[texture]"
      mod-path=""
      @resize="size = $event"
      @saved="finishSave"
    />
  </main>
</template>

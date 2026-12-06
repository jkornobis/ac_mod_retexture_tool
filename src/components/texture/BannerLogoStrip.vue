<script setup lang="ts">
import { useLogoBackdrop } from '@/composables/useLogoBackdrop'
import { fitLabel } from '@/lib/bannerFit'
import type { BannerEntry, FitMode, Texture } from '@/types/index'

defineProps<{
  banners: BannerEntry[]
  thumbnails: Record<string, string>
  selectedId?: string
  texture: Texture
  fit: FitMode
  /** A column that fills the height, instead of a row that scrolls sideways. */
  vertical?: boolean
}>()

const emit = defineEmits<{
  select: [banner: BannerEntry]
}>()

const { backdropFor } = useLogoBackdrop()

defineExpose({ backdropFor, fitLabel, emit })
</script>

<template>
  <div v-if="banners.length > 1" class="space-y-1" :class="vertical ? 'flex min-h-0 flex-1 flex-col' : ''" role="group" aria-label="Logos">
    <p class="text-[10px] text-muted-foreground">Logo: swap it and watch the banner change</p>
    <div :class="vertical ? 'grid min-h-0 flex-1 grid-cols-2 content-start gap-2 overflow-y-auto pr-1' : 'flex gap-2 overflow-x-auto pb-1'">
      <button
        v-for="banner in banners"
        :key="banner.id"
        type="button"
        :title="`${banner.name}, ${fitLabel(fit, banner, texture).text}`"
        :aria-pressed="selectedId === banner.id"
        :aria-label="banner.name"
        class="rounded-md border hover:border-primary"
        :class="[vertical ? 'w-full' : 'w-16 shrink-0', selectedId === banner.id ? 'ring-2 ring-primary' : '']"
        @click="emit('select', banner)"
      >
        <span class="block h-12 bg-checkerboard rounded-t-md overflow-hidden" :class="backdropFor(thumbnails[banner.id])">
          <img
            v-if="thumbnails[banner.id]"
            :src="thumbnails[banner.id]"
            alt=""
            class="w-full h-full object-contain"
            draggable="false"
          />
        </span>
        <span class="block px-1 py-0.5 text-[9.5px] truncate">{{ banner.name }}</span>
      </button>
    </div>
  </div>
</template>

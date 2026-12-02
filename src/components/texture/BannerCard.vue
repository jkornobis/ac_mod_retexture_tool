<script setup lang="ts">
import { useLogoBackdrop } from '@/composables/useLogoBackdrop'
import type { BannerEntry } from '@/types/index'

/** A banner as it looks everywhere: its picture on the transparency checker, and its name. */
defineProps<{
  banner: BannerEntry
  thumbnail?: string
  /** A small picture, for a dense grid. */
  compact?: boolean
  /** The picture is taller, as in the Banner Library. */
  tall?: boolean
}>()

const { backdropFor } = useLogoBackdrop()

defineExpose({ backdropFor })
</script>

<template>
  <div class="banner-card flex min-w-0 flex-col">
    <div
      class="flex items-center justify-center overflow-hidden rounded-t-md bg-checkerboard"
      :class="[compact ? 'h-12' : tall ? 'h-28 p-1' : 'h-24 p-1', backdropFor(thumbnail)]"
    >
      <img
        v-if="thumbnail"
        :src="thumbnail"
        :alt="banner.name"
        loading="lazy"
        class="max-h-full max-w-full object-contain"
      />
    </div>
    <div class="px-1.5 py-1">
      <p class="truncate text-xs font-medium" :class="compact ? 'text-[10px]' : ''" :title="banner.name">
        {{ banner.name }}
      </p>
      <slot>
        <p class="font-mono text-[10.5px] text-muted-foreground">{{ banner.width }}×{{ banner.height }}</p>
      </slot>
    </div>
  </div>
</template>

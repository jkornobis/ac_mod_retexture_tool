<script setup lang="ts">
import { ref } from 'vue'
import { fitLabel, type StretchLevel } from '@/lib/bannerFit'
import { nextGridIndex } from '@/lib/gridNavigation'
import type { BannerEntry, FitMode, Texture } from '@/types/index'

const GRID_COLUMNS = 4

const LEVEL_CLASS: Record<StretchLevel, string> = {
  good: 'text-emerald-600 dark:text-emerald-400',
  ok: 'text-amber-600 dark:text-amber-400',
  heavy: 'text-red-600 dark:text-red-400',
}

defineProps<{
  banners: BannerEntry[]
  thumbnails: Record<string, string>
  selectedId?: string
  texture: Texture
  fit: FitMode
}>()

const emit = defineEmits<{
  select: [banner: BannerEntry]
}>()

const grid = ref<HTMLElement | null>(null)

function handleKeydown(e: KeyboardEvent) {
  const cards = [...(grid.value?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
  const current = cards.indexOf(document.activeElement as HTMLButtonElement)
  const target = nextGridIndex(e.key, current, cards.length, GRID_COLUMNS)
  if (target < 0 || target === current) return
  e.preventDefault()
  cards[target].focus()
}

defineExpose({ LEVEL_CLASS, fitLabel, grid, emit, handleKeydown })
</script>

<template>
  <div
    ref="grid"
    role="group"
    aria-label="Banners"
    class="grid grid-cols-4 gap-2 overflow-y-auto max-h-48"
    @keydown="handleKeydown"
  >
    <button
      v-for="banner in banners"
      :key="banner.id"
      type="button"
      :aria-pressed="selectedId === banner.id"
      class="flex flex-col rounded-md border text-left hover:border-primary"
      :class="selectedId === banner.id ? 'ring-2 ring-primary' : ''"
      @click="emit('select', banner)"
    >
      <div class="h-12 flex items-center justify-center bg-checkerboard rounded-t-md overflow-hidden">
        <img
          v-if="thumbnails[banner.id]"
          :src="thumbnails[banner.id]"
          :alt="banner.name"
          class="max-w-full max-h-full object-contain"
        />
      </div>
      <div class="px-1.5 py-1">
        <p class="text-[10px] font-medium truncate" :title="banner.name">{{ banner.name }}</p>
        <p class="text-[9.5px] font-mono" :class="LEVEL_CLASS[fitLabel(fit, banner, texture).level]">
          {{ fitLabel(fit, banner, texture).text }}
        </p>
      </div>
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import BannerCard from '@/components/texture/BannerCard.vue'
import { useLogoBackdrop } from '@/composables/useLogoBackdrop'
import { fitLabel, type StretchLevel } from '@/lib/bannerFit'
import { nextGridIndex } from '@/lib/gridNavigation'
import type { BannerEntry, FitMode, Texture } from '@/types/index'

const GRID_COLUMNS = 4

const LEVEL_CLASS: Record<StretchLevel, string> = {
  good: 'text-emerald-600 dark:text-emerald-400',
  ok: 'text-amber-600 dark:text-amber-400',
  heavy: 'text-red-600 dark:text-red-400',
}

const props = defineProps<{
  banners: BannerEntry[]
  thumbnails: Record<string, string>
  selectedId?: string
  texture: Texture
  fit: FitMode
  /** Large cards that fill the space, as in the Banner Library. */
  large?: boolean
}>()

const emit = defineEmits<{
  select: [banner: BannerEntry]
}>()

const { backdropFor } = useLogoBackdrop()
const grid = ref<HTMLElement | null>(null)

function handleKeydown(e: KeyboardEvent) {
  const cards = [...(grid.value?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
  const current = cards.indexOf(document.activeElement as HTMLButtonElement)
  // The large grid fits as many columns as there is room for: count the first row.
  const columns = props.large
    ? cards.filter((c) => c.offsetTop === cards[0]?.offsetTop).length
    : GRID_COLUMNS
  const target = nextGridIndex(e.key, current, cards.length, columns)
  if (target < 0 || target === current) return
  e.preventDefault()
  cards[target].focus()
}

defineExpose({ BannerCard, backdropFor, LEVEL_CLASS, fitLabel, grid, emit, handleKeydown })
</script>

<template>
  <div
    ref="grid"
    role="group"
    aria-label="Banners"
    class="grid gap-2 overflow-y-auto"
    :class="large ? 'min-h-0 flex-1 content-start pr-1' : 'grid-cols-4 max-h-48'"
    :style="large ? 'grid-template-columns: repeat(auto-fill, minmax(200px, 1fr))' : undefined"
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
      <BannerCard :banner="banner" :thumbnail="thumbnails[banner.id]" :compact="!large">
        <p class="text-[9.5px] font-mono" :class="LEVEL_CLASS[fitLabel(fit, banner, texture).level]">
          {{ fitLabel(fit, banner, texture).text }}
        </p>
      </BannerCard>
    </button>
  </div>
</template>

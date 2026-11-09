<script setup lang="ts">
import { computed } from 'vue'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerFitIcon from './BannerFitIcon.vue'
import type { Anchor, BannerSettings, FitMode } from '@/types/index'

const props = defineProps<{ layer: 'logo' | 'flag' }>()

const FIT_OPTIONS: { value: FitMode; label: string; hint: string }[] = [
  { value: 'stretch', label: 'Stretch', hint: 'Squeeze the picture to the texture shape' },
  { value: 'contain', label: 'Fit inside', hint: 'Keep its shape, show the layer below around it' },
  { value: 'cover', label: 'Fill', hint: 'Keep its shape, trim what overflows' },
]
const ANCHORS: Anchor[] = [0, 0.5, 1]
const ANCHOR_NAMES = ['top', 'middle', 'bottom']
const SIDE_NAMES = ['left', 'centre', 'right']
const MIN_SCALE = 10
const STEP = 5

// Each layer keeps its own fit, position and size; the logo's keep the original names.
const KEYS = {
  logo: { fit: 'fit', x: 'alignX', y: 'alignY', size: 'scalePercent' },
  flag: { fit: 'flagFit', x: 'flagAlignX', y: 'flagAlignY', size: 'flagScalePercent' },
} as const

const { settings, updateSettings } = useBannerLibrary()

const keys = computed(() => KEYS[props.layer])
const fit = computed(() => settings.value[keys.value.fit])
const alignX = computed(() => settings.value[keys.value.x])
const alignY = computed(() => settings.value[keys.value.y])
const size = computed(() => settings.value[keys.value.size])
// A flag is zoomed in to crop it, a logo only shrinks or grows a little.
const maxScale = computed(() => (props.layer === 'flag' ? 300 : 200))
// Stretch fills the whole texture, so there is nothing to place.
const isPlaceable = computed(() => fit.value !== 'stretch')

function save(change: Partial<BannerSettings>) {
  updateSettings(change).catch((err) => console.error('Failed to save banner settings:', err))
}

function setFit(value: FitMode) {
  save({ [keys.value.fit]: value })
}

function setAnchor(x: Anchor, y: Anchor) {
  save({ [keys.value.x]: x, [keys.value.y]: y })
}

function isAnchored(x: Anchor, y: Anchor) {
  return alignX.value === x && alignY.value === y
}

function nameOf(x: number, y: number) {
  return `${ANCHOR_NAMES[y]} ${SIDE_NAMES[x]}`
}

function handleSize(e: Event) {
  save({ [keys.value.size]: Number((e.target as HTMLInputElement).value) })
}

defineExpose({
  FIT_OPTIONS,
  ANCHORS,
  MIN_SCALE,
  STEP,
  keys,
  fit,
  alignX,
  alignY,
  size,
  maxScale,
  isPlaceable,
  setFit,
  BannerFitIcon,
  setAnchor,
  isAnchored,
  nameOf,
  handleSize,
})
</script>

<template>
  <div class="space-y-2" :aria-label="`${layer === 'flag' ? 'Flag' : 'Logo'} placement`" role="group">
    <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Fit">
      <span class="mr-1">Fit</span>
      <button
        v-for="option in FIT_OPTIONS"
        :key="option.value"
        type="button"
        :title="option.hint"
        :aria-pressed="fit === option.value"
        class="px-2 py-0.5 rounded border"
        :class="fit === option.value ? 'bg-primary text-primary-foreground border-primary' : 'hover:border-primary'"
        @click="setFit(option.value)"
      >
        <BannerFitIcon :mode="option.value" class="mr-1 align-[-2px]" />{{ option.label }}
      </button>
    </div>
    <div class="flex flex-wrap items-center gap-3" :class="isPlaceable ? '' : 'opacity-50'">
      <div class="grid grid-cols-3 gap-0.5" role="group" aria-label="Position">
        <template v-for="(y, row) in ANCHORS" :key="y">
          <button
            v-for="(x, col) in ANCHORS"
            :key="`${x}-${y}`"
            type="button"
            :disabled="!isPlaceable"
            :title="nameOf(col, row)"
            :aria-label="nameOf(col, row)"
            :aria-pressed="isAnchored(x, y)"
            class="w-4 h-4 rounded-sm border"
            :class="isAnchored(x, y) ? 'bg-primary border-primary' : 'hover:border-primary'"
            @click="setAnchor(x, y)"
          />
        </template>
      </div>
      <label class="flex items-center gap-2">
        Size
        <input
          type="range"
          :min="MIN_SCALE"
          :max="maxScale"
          :step="STEP"
          :value="size"
          :disabled="!isPlaceable"
          aria-label="Size"
          @input="handleSize"
        />
        <span class="w-9 tabular-nums">{{ size }}%</span>
      </label>
    </div>
    <p v-if="!isPlaceable" class="text-[10.5px]">Stretch fills the whole texture, so there is no position.</p>
  </div>
</template>

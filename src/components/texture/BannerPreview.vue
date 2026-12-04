<script setup lang="ts">
import { Loader2Icon, MaximizeIcon, MinimizeIcon } from 'lucide-vue-next'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import type { Texture, Turn } from '@/types/index'
import BannerCompare from './BannerCompare.vue'

const props = defineProps<{
  texture: Texture
  previewUrl?: string
  isRendering: boolean
  error?: string
  /** How a tall texture is turned; it is shown lying flat while it is. */
  turn?: Turn
  /** A lower ceiling for the picture, when something else needs the room. */
  maxHeight?: string
  /** Leave out the real-pixel view, for a picture that is drawn on. */
  noActual?: boolean
  /** Where the New/Current divider starts; 100 shows only the new picture. */
  defaultSplit?: number
}>()

const DEFAULT_SPLIT = 60

const split = ref(props.defaultSplit ?? DEFAULT_SPLIT)
const toggle = ref<HTMLButtonElement | null>(null)
const actual = ref(false)

function leaveActual() {
  actual.value = false
  nextTick(() => toggle.value?.focus())
}

// A picture that is being redrawn, or whose redraw failed, is not what the options now say.
// A redraw that takes no time is not worth a warning: the dimming and the badge only appear when
// it is slow, so dragging or a quick change never flickers.
const SLOW_MS = 250
const isSlow = ref(false)
let slowTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => props.isRendering,
  (on) => {
    clearTimeout(slowTimer)
    isSlow.value = false
    if (on) slowTimer = setTimeout(() => (isSlow.value = true), SLOW_MS)
  },
  { immediate: true },
)
onUnmounted(() => clearTimeout(slowTimer))

const isOutOfDate = computed(() => isSlow.value || props.error !== undefined)
// A turned flag is judged lying flat, but it sits upright in the game; show that too.
const isUpright = computed(
  () => props.turn !== undefined && props.turn !== 'none' && props.texture.height > props.texture.width,
)
const uprightPictures = computed(() =>
  [
    { label: 'New', alt: `New ${props.texture.name} upright`, src: props.previewUrl },
    { label: 'Current', alt: `Current ${props.texture.name} upright`, src: props.texture.previewUrl },
  ].filter((picture) => picture.src),
)
const canCompare = computed(() => Boolean(props.previewUrl && props.texture.previewUrl))

defineExpose({
  Loader2Icon,
  MaximizeIcon,
  MinimizeIcon,
  BannerCompare,
  split,
  actual,
  toggle,
  leaveActual,
  isSlow,
  isOutOfDate,
  isUpright,
  uprightPictures,
  canCompare,
})
</script>

<template>
  <div class="space-y-2">
    <figure class="space-y-1">
      <BannerCompare
        :new-src="previewUrl"
        :new-alt="`New ${texture.name}`"
        :current-src="texture.previewUrl"
        :current-alt="`Current ${texture.name}`"
        :turn="turn ?? 'none'"
        :width="texture.width"
        :height="texture.height"
        :split="split"
        :actual="actual"
        :max-height="maxHeight"
        :dimmed="isOutOfDate && Boolean(previewUrl)"
        @exit="leaveActual"
      >
        <template #frame><slot name="frame" /></template>
        <span
          v-if="isSlow"
          class="absolute top-2 right-2 flex items-center gap-1 rounded bg-background/80 px-2 py-0.5 text-[11px]"
          role="status"
        >
          <Loader2Icon :size="12" class="animate-spin" />
          Updating
        </span>
      </BannerCompare>
      <figcaption class="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
        <span>New, at {{ texture.width }}×{{ texture.height }}</span>
        <button
          v-if="!noActual"
          ref="toggle"
          type="button"
          class="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 hover:border-primary"
          :aria-pressed="actual"
          title="Show the real pixels, and drag to look around"
          @click="actual = !actual"
        >
          <component :is="actual ? MinimizeIcon : MaximizeIcon" :size="11" />
          {{ actual ? 'Fit to window' : 'Real pixels (1:1)' }}
        </button>
      </figcaption>
    </figure>
    <label v-if="canCompare" class="flex items-center gap-2 text-[11px] text-muted-foreground">
      <span>New</span>
      <input
        v-model.number="split"
        type="range"
        min="0"
        max="100"
        step="1"
        class="flex-1"
        aria-label="Compare the new banner with the current one"
        :aria-valuetext="`${split}% new, ${100 - split}% current`"
      />
      <span>Current</span>
    </label>
    <section v-if="isUpright && uprightPictures.length" class="space-y-1" aria-label="Upright, as it sits in the game">
      <p class="text-[10px] text-muted-foreground">Upright, as it sits in the game</p>
      <div class="flex justify-center gap-4">
        <figure v-for="picture in uprightPictures" :key="picture.label" class="space-y-1">
          <div
            class="bg-checkerboard rounded border overflow-hidden h-[min(28vh,280px)]"
            :style="{ aspectRatio: `${texture.width} / ${texture.height}`, opacity: isOutOfDate && picture.label === 'New' ? 0.55 : 1 }"
          >
            <img :src="picture.src" :alt="picture.alt" class="block w-full h-full object-fill" draggable="false" />
          </div>
          <figcaption class="text-center text-[10px] text-muted-foreground">{{ picture.label }}</figcaption>
        </figure>
      </div>
    </section>
    <p v-if="error" class="text-xs text-red-600" role="alert">
      {{ error }}
      <span v-if="previewUrl" class="text-muted-foreground">The picture above is the last one that worked.</span>
    </p>
  </div>
</template>

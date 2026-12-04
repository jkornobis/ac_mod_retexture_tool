<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Turn } from '@/types/index'

const emit = defineEmits<{ exit: [] }>()

const props = defineProps<{
  newSrc?: string
  newAlt: string
  currentSrc?: string
  currentAlt: string
  turn: Turn
  width: number
  height: number
  /** Share of the picture, from the left, that shows the new one; the rest shows the current one. */
  split: number
  /** Show the picture at its real pixel size and let it be dragged, instead of fitted. */
  actual: boolean
  /** Dim the picture while it is out of date. */
  dimmed: boolean
  maxHeight?: string
}>()

// A turned tall texture is shown lying flat, the way it is composed, not as it will sit on the car.
const isFlat = computed(() => props.turn !== 'none' && props.height > props.width)
const composed = computed(() =>
  isFlat.value
    ? { width: props.height, height: props.width }
    : { width: props.width, height: props.height },
)
const hasBoth = computed(() => Boolean(props.newSrc && props.currentSrc))

const frame = computed(() => {
  const { width, height } = composed.value
  const sized = props.actual ? `${width}px` : `min(100cqw, calc(100cqh * ${width / height}))`
  return {
    aspectRatio: `${width} / ${height}`,
    width: sized,
    containerType: 'size',
    opacity: props.dimmed ? 0.55 : 1,
  }
})

// The window around the picture hugs its shape, so a wide banner is not lost in a tall black box.
const viewportStyle = computed(() => {
  const cap = props.maxHeight ?? 'min(60vh, 620px)'
  if (props.actual) return { height: cap, containerType: 'size' }
  const { width, height } = composed.value
  return {
    aspectRatio: `${width} / ${height}`,
    width: '100%',
    maxHeight: cap,
    containerType: 'size',
  }
})

const lying = computed(() => ({
  width: '100cqh',
  height: '100cqw',
  transform: `translate(-50%, -50%) rotate(${props.turn === 'cw' ? -90 : 90}deg)`,
}))

const clip = computed(() =>
  hasBoth.value ? { clipPath: `inset(0 ${100 - props.split}% 0 0)` } : {},
)

// Dragging the picture pans it when it is shown at its real size.
const viewport = ref<HTMLElement | null>(null)
let grab: { x: number; y: number; left: number; top: number } | undefined

function startPan(e: PointerEvent) {
  const box = viewport.value
  if (!props.actual || !box) return
  grab = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop }
  box.setPointerCapture?.(e.pointerId)
}

function movePan(e: PointerEvent) {
  const box = viewport.value
  if (!grab || !box) return
  box.scrollLeft = grab.left - (e.clientX - grab.x)
  box.scrollTop = grab.top - (e.clientY - grab.y)
}

const PAN_STEP = 48

// Arrow keys pan the real-pixel view (Shift pans faster); Escape goes back to the fitted view.
function handleKeydown(e: KeyboardEvent) {
  const box = viewport.value
  if (!props.actual || !box) return
  const step = e.shiftKey ? PAN_STEP * 4 : PAN_STEP
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('exit')
    return
  }
  const move = moves[e.key]
  if (!move) return
  e.preventDefault()
  box.scrollLeft += move[0]
  box.scrollTop += move[1]
}

function endPan() {
  grab = undefined
}

defineExpose({
  isFlat,
  composed,
  hasBoth,
  frame,
  viewportStyle,
  lying,
  clip,
  viewport,
  startPan,
  movePan,
  endPan,
  handleKeydown,
  emit,
})
</script>

<template>
  <div
    ref="viewport"
    class="relative flex bg-checkerboard rounded border"
    :class="actual ? 'overflow-auto cursor-grab' : 'overflow-hidden'"
    :style="viewportStyle"
    :tabindex="actual ? 0 : undefined"
    :role="actual ? 'region' : undefined"
    :aria-label="actual ? 'Picture at real size. Arrow keys look around, Escape goes back.' : undefined"
    @keydown="handleKeydown"
    @pointerdown="startPan"
    @pointermove="movePan"
    @pointerup="endPan"
    @pointercancel="endPan"
  >
    <div class="relative m-auto shrink-0 transition-opacity" :data-flat="isFlat ? '' : undefined" :style="frame">
      <template v-for="layer in [
        { src: currentSrc, alt: currentAlt, style: {} },
        { src: newSrc, alt: newAlt, style: clip },
      ]" :key="layer.alt">
        <div v-if="layer.src" class="absolute inset-0" :style="layer.style">
          <img
            v-if="isFlat"
            :src="layer.src"
            :alt="layer.alt"
            draggable="false"
            class="absolute left-1/2 top-1/2 max-w-none select-none"
            :style="lying"
          />
          <img
            v-else
            :src="layer.src"
            :alt="layer.alt"
            draggable="false"
            class="block w-full h-full object-fill select-none"
          />
        </div>
      </template>
      <div
        v-if="hasBoth"
        class="absolute inset-y-0 w-px bg-white/90 shadow pointer-events-none"
        :style="{ left: `${split}%` }"
        data-divider
      />
      <slot name="frame" />
    </div>
    <slot />
  </div>
</template>

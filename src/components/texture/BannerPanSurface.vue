<script setup lang="ts">
import { computed } from 'vue'
import { moved } from '@/lib/bannerPan'

/**
 * A see-through layer over a picture of a texture: dragging it moves the banner inside the space it
 * fills, so it follows the pointer. The space (a part, a box or the whole texture) only masks it.
 */
const props = defineProps<{
  /** The size the picture shows, in the texture's own pixels. */
  size: { width: number; height: number }
  /** How far the banner can move on each side: see `freeSpace`. */
  room: { x: number; y: number }
  /** Where it sits now, 0 to 1 on each side. */
  align: { x: number; y: number }
}>()

const emit = defineEmits<{ change: [x: number, y: number] }>()

const canPan = computed(() => Math.abs(props.room.x) >= 1 || Math.abs(props.room.y) >= 1)

let grab: { x: number; y: number; align: { x: number; y: number } } | undefined

function start(event: PointerEvent) {
  if (!canPan.value) return
  event.preventDefault()
  grab = { x: event.clientX, y: event.clientY, align: { ...props.align } }
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function move(event: PointerEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  if (!grab || box.width === 0 || box.height === 0) return
  // Pixels on screen become pixels of the texture.
  const dx = ((event.clientX - grab.x) / box.width) * props.size.width
  const dy = ((event.clientY - grab.y) / box.height) * props.size.height
  emit('change', moved(grab.align.x, props.room.x, dx), moved(grab.align.y, props.room.y, dy))
}

function end() {
  grab = undefined
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

// Arrow keys move the banner too: ten texture pixels a press, fifty with Shift.
function key(event: KeyboardEvent) {
  const arrow = ARROWS[event.key]
  if (!arrow || !canPan.value) return
  event.preventDefault()
  const step = event.shiftKey ? 50 : 10
  emit(
    'change',
    moved(props.align.x, props.room.x, arrow[0] * step),
    moved(props.align.y, props.room.y, arrow[1] * step),
  )
}

defineExpose({ canPan, start, move, end, key })
</script>

<template>
  <div
    class="pan-surface absolute inset-0 select-none"
    :class="canPan ? 'cursor-grab' : ''"
    :tabindex="canPan ? 0 : undefined"
    :role="canPan ? 'application' : undefined"
    :aria-label="canPan ? 'Banner position. Drag, or use the arrow keys to move it.' : undefined"
    style="touch-action: none"
    @pointerdown.stop="start"
    @pointermove="move"
    @pointerup="end"
    @pointercancel="end"
    @keydown="key"
  >
    <slot />
  </div>
</template>

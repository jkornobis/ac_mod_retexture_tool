<script setup lang="ts">
import { type CutAxis, sameRegion } from '@/lib/bannerParts'
import type { TextureRegion } from '@/types/index'

/**
 * The parts of a sheet drawn on the picture of it: the chosen one in a firm double outline, the
 * others lighter, so the picture is also the map. A click on another part chooses it; in a cut
 * mode a click cuts the part where it was clicked.
 */
const props = defineProps<{
  size: { width: number; height: number }
  boards: TextureRegion[]
  selected?: TextureRegion
  /** Parts already dressed and kept. */
  kept?: TextureRegion[]
  mode: 'choose' | CutAxis
}>()

const emit = defineEmits<{
  select: [board: TextureRegion]
  cut: [board: TextureRegion, axis: CutAxis, at: number]
}>()

const isSelected = (board: TextureRegion) => sameRegion(props.selected, board)
const isKept = (board: TextureRegion) => (props.kept ?? []).some((k) => sameRegion(k, board))
const isLeft = (board: TextureRegion) => board.plain === true && !isKept(board)

const pct = (value: number, total: number) => `${(value / total) * 100}%`

function placeOf(board: TextureRegion) {
  return {
    left: pct(board.x, props.size.width),
    top: pct(board.y, props.size.height),
    width: pct(board.width, props.size.width),
    height: pct(board.height, props.size.height),
  }
}

function label(board: TextureRegion, index: number) {
  const state = isKept(board) ? ' · kept' : isLeft(board) ? ' · plain, left as it is' : ''
  return `Part ${index + 1} · ${board.width}×${board.height}${state}`
}

function look(board: TextureRegion) {
  if (isSelected(board)) return 'part-chosen'
  if (isKept(board)) return 'part-kept'
  return isLeft(board) ? 'part-left' : 'part-other'
}

function handle(event: MouseEvent, board: TextureRegion) {
  if (props.mode === 'choose') {
    emit('select', board)
    return
  }
  const stage = (event.currentTarget as HTMLElement).offsetParent as HTMLElement | null
  const box = stage?.getBoundingClientRect()
  if (!box || box.width === 0 || box.height === 0) return
  const at =
    props.mode === 'vertical'
      ? ((event.clientX - box.left) / box.width) * props.size.width
      : ((event.clientY - box.top) / box.height) * props.size.height
  emit('cut', board, props.mode, at)
}

defineExpose({ isSelected, isKept, isLeft, look, label, placeOf, handle, emit })
</script>

<template>
  <button
    v-for="(board, i) in boards"
    :key="`${board.x}-${board.y}-${board.width}-${board.height}`"
    type="button"
    class="part-outline absolute"
    :class="[look(board), isSelected(board) && mode === 'choose' ? 'pointer-events-none' : 'cursor-pointer']"
    :style="placeOf(board)"
    :aria-label="label(board, i)"
    :aria-pressed="isSelected(board)"
    @pointerdown.stop
    @click="handle($event, board)"
  >
    <span class="part-badge absolute left-1 top-1 rounded bg-black/75 px-1.5 text-xs font-bold leading-5 text-white">
      {{ isKept(board) ? '✓' : isLeft(board) ? '–' : i + 1 }}
    </span>
  </button>
</template>

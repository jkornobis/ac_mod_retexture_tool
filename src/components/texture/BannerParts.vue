<script setup lang="ts">
import { computed, ref } from 'vue'
import { type CutAxis, sameRegion } from '@/lib/bannerParts'
import type { Texture, TextureRegion } from '@/types/index'

const props = defineProps<{
  texture: Texture
  boards: TextureRegion[]
  selected?: TextureRegion
  /** Boards already dressed and kept; the next one is added to them. */
  kept?: TextureRegion[]
  canKeep?: boolean
  /** Show only the slim bar (switch part, keep it) or only the sheet map; both when left out. */
  only?: 'bar' | 'map' | 'cuts'
  /** What a click on a part does, when the parts are drawn somewhere else, such as on the preview. */
  cutMode?: 'choose' | CutAxis
}>()

const emit = defineEmits<{
  select: [region: TextureRegion | undefined]
  cut: [board: TextureRegion, axis: CutAxis, at: number]
  restore: []
  keep: []
  /** Leave this part as it is, dropping what was kept on it, and move on. */
  leave: []
  'update:cutMode': [mode: 'choose' | CutAxis]
}>()

type Mode = 'choose' | CutAxis

const local = ref<Mode>('choose')
const mode = computed<Mode>({
  get: () => props.cutMode ?? local.value,
  set: (value) => {
    local.value = value
    emit('update:cutMode', value)
  },
})
const stage = ref<HTMLElement | null>(null)

function isSelected(board: TextureRegion) {
  return sameRegion(props.selected, board)
}

function isKept(board: TextureRegion) {
  return (props.kept ?? []).some((k) => sameRegion(k, board))
}

/** A part that is not a sign starts as left alone, so it is not asked for. */
function isLeft(board: TextureRegion) {
  return board.plain === true && !isKept(board)
}

function label(board: TextureRegion, index: number) {
  const state = isKept(board) ? ' · kept' : isLeft(board) ? ' · plain, left as it is' : ''
  return `Part ${index + 1} · ${board.width}×${board.height}${state}`
}

const pct = (value: number, total: number) => `${(value / total) * 100}%`

function boardStyle(board: TextureRegion) {
  return {
    left: pct(board.x, props.texture.width),
    top: pct(board.y, props.texture.height),
    width: pct(board.width, props.texture.width),
    height: pct(board.height, props.texture.height),
  }
}

// In choose mode a click picks the board; in a cut mode it cuts the board under the pointer.
function handleBoard(event: MouseEvent, board: TextureRegion) {
  if (mode.value === 'choose') {
    emit('select', board)
    return
  }
  const box = stage.value?.getBoundingClientRect()
  if (!box || box.width === 0 || box.height === 0) return
  const at =
    mode.value === 'vertical'
      ? ((event.clientX - box.left) / box.width) * props.texture.width
      : ((event.clientY - box.top) / box.height) * props.texture.height
  emit('cut', board, mode.value, at)
}

const position = computed(() => {
  const here = props.boards.findIndex((b) => isSelected(b))
  return here < 0 ? 0 : here
})
const isLast = computed(() => position.value >= props.boards.length - 1)
const toDress = computed(() => props.boards.filter((b) => !isLeft(b)))
const keptCount = computed(() => props.boards.filter((b) => isKept(b)).length)
const allKept = computed(
  () => toDress.value.length > 0 && keptCount.value === toDress.value.length,
)
const onPlain = computed(() => props.boards.some((b) => isSelected(b) && isLeft(b)))

const hint = computed(() => {
  if (allKept.value) return 'All parts are kept. Press Use this banner to apply them.'
  if (onPlain.value)
    return 'This part looks plain, not a sign, so it stays as it is. Keep a banner on it only if you want one.'
  if (props.only === 'map')
    return 'A part gets a banner only when you pick one for it, then keep it. Dirt at the foot of a sign is kept.'
  return 'Dress this part, then keep it. A part you skip stays as it is. Dirt at the foot of a sign is kept.'
})

function closeAdjust(event: Event) {
  if (!(event.target as HTMLDetailsElement).open) mode.value = 'choose'
}

defineExpose({ hint, isSelected, isKept, isLeft, toDress, onPlain, position, isLast, keptCount, allKept, label, boardStyle, handleBoard, mode, stage, emit, closeAdjust })
</script>

<template>
  <div class="space-y-2" role="group" aria-label="Part of the texture">
    <div v-if="only === 'bar'" class="parts-bar flex flex-wrap items-center gap-2 rounded-md border px-2 py-1.5">
      <p class="text-xs font-semibold" aria-live="polite">
        {{ selected ? `Part ${position + 1} of ${boards.length}` : 'Whole texture' }}
      </p>
      <ol class="flex flex-wrap gap-1" aria-label="Parts">
        <li v-for="(board, i) in boards" :key="`b-${board.x}-${board.y}-${board.width}-${board.height}`">
          <button
            type="button"
            class="parts-step h-7 min-w-7 rounded-full border px-2 text-xs"
            :aria-pressed="isSelected(board)"
            :aria-label="label(board, i)"
            :class="[
              isSelected(board) ? 'ring-2 ring-primary' : '',
              isKept(board) ? 'bg-green-600/30' : '',
            ]"
            @click="emit('select', board)"
          >
            {{ isKept(board) ? '✓' : isLeft(board) ? '–' : i + 1 }}
          </button>
        </li>
      </ol>
      <span class="flex-1" />
      <span class="text-[11px] text-muted-foreground">
        {{ allKept ? 'All parts kept' : `${keptCount} of ${toDress.length} kept` }}
      </span>
      <button
        v-if="selected"
        type="button"
        class="parts-leave rounded-md border px-2 py-1 text-xs"
        title="No banner on this part: it stays as it is, and the next part opens"
        @click="emit('leave')"
      >
        Leave as it is
      </button>
      <button
        v-if="selected"
        type="button"
        class="parts-keep rounded-md border px-2 py-1 text-xs font-semibold"
        :disabled="!canKeep"
        @click="emit('keep')"
      >
        {{ isLast ? 'Keep this part' : 'Keep and next' }}
      </button>
    </div>

    <div
      v-if="only !== 'bar' && only !== 'cuts'"
      ref="stage"
      class="relative w-full overflow-hidden rounded-md border bg-checkerboard"
      :class="mode === 'choose' ? 'cursor-pointer' : 'cursor-crosshair'"
      :style="{ aspectRatio: `${texture.width} / ${texture.height}`, maxHeight: '260px' }"
    >
      <img
        v-if="texture.previewUrl"
        :src="texture.previewUrl"
        :alt="`${texture.name}, as it is now`"
        class="absolute inset-0 block h-full w-full object-fill"
        draggable="false"
      />
      <button
        v-for="(board, i) in boards"
        :key="`${board.x}-${board.y}-${board.width}-${board.height}`"
        type="button"
        class="parts-board absolute border-2 border-dashed border-white text-[11px] font-bold text-white"
        :class="
          isSelected(board)
            ? 'bg-red-600/35 border-solid border-red-500'
            : isKept(board)
              ? 'bg-green-600/25 border-solid border-green-400'
              : 'bg-black/0 hover:bg-white/15'
        "
        :style="boardStyle(board)"
        :aria-label="label(board, i)"
        :aria-pressed="isSelected(board)"
        @click="handleBoard($event, board)"
      >
        <span class="absolute left-1 top-0.5 rounded bg-black/60 px-1">{{ i + 1 }}</span>
      </button>
    </div>

    <p v-if="only === 'map' && selected" class="text-xs text-muted-foreground">{{ hint }}</p>

    <div v-if="!only && selected && boards.length > 1" class="space-y-2 rounded-md border p-2" aria-label="Parts stepper" role="group">
      <div class="flex items-center justify-between gap-2">
        <p class="text-sm font-semibold" aria-live="polite">Part {{ position + 1 }} of {{ boards.length }}</p>
        <p class="text-[11px] text-muted-foreground">
          {{ keptCount }} of {{ toDress.length }} kept
        </p>
      </div>
      <ol class="flex flex-wrap gap-1" aria-label="Parts">
        <li v-for="(board, i) in boards" :key="`s-${board.x}-${board.y}-${board.width}-${board.height}`">
          <button
            type="button"
            class="parts-step h-7 min-w-7 rounded-full border px-2 text-xs"
            :aria-pressed="isSelected(board)"
            :aria-label="label(board, i)"
            :class="[
              isSelected(board) ? 'ring-2 ring-primary' : '',
              isKept(board) ? 'bg-green-600/30' : '',
            ]"
            @click="emit('select', board)"
          >
            {{ isKept(board) ? '✓' : isLeft(board) ? '–' : i + 1 }}
          </button>
        </li>
      </ol>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="rounded-md border px-2 py-1 text-xs"
          :disabled="position === 0"
          @click="emit('select', boards[position - 1])"
        >
          Back
        </button>
        <button
          type="button"
          class="rounded-md border px-2 py-1 text-xs"
          :disabled="isLast"
          title="Leave this part as it is and go to the next one"
          @click="emit('select', boards[position + 1])"
        >
          Skip
        </button>
        <button
          type="button"
          class="rounded-md border px-2 py-1 text-xs font-semibold"
          :disabled="!canKeep"
          @click="emit('keep')"
        >
          {{ isLast ? 'Keep this part' : 'Keep and next' }}
        </button>
      </div>
      <p class="text-xs" :class="allKept ? '' : 'text-muted-foreground'">{{ hint }}</p>
    </div>

    <details v-if="only !== 'bar'" class="text-xs" @toggle="closeAdjust">
      <summary class="cursor-pointer text-muted-foreground">Adjust the cuts</summary>
      <div class="mt-1.5 flex flex-wrap items-center gap-1.5" role="group" aria-label="What a click does">
        <span class="text-muted-foreground">Click to</span>
        <button
          type="button"
          class="rounded-md border px-2 py-0.5"
          :aria-pressed="mode === 'choose'"
          @click="mode = 'choose'"
        >
          Choose a part
        </button>
        <button
          type="button"
          class="rounded-md border px-2 py-0.5"
          :aria-pressed="mode === 'vertical'"
          title="Cut a board in two, left and right"
          @click="mode = 'vertical'"
        >
          Cut vertically
        </button>
        <button
          type="button"
          class="rounded-md border px-2 py-0.5"
          :aria-pressed="mode === 'horizontal'"
          title="Cut a board in two, top and bottom"
          @click="mode = 'horizontal'"
        >
          Cut horizontally
        </button>
        <button type="button" class="rounded-md border px-2 py-0.5" @click="emit('restore')">
          Reset cuts
        </button>
        <button
          type="button"
          class="rounded-md border px-2 py-0.5"
          :aria-pressed="!selected"
          @click="emit('select', undefined)"
        >
          Whole texture
        </button>
      </div>
    </details>
  </div>
</template>

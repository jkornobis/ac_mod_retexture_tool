<script setup lang="ts">
import { open as openFolderDialog } from '@tauri-apps/plugin-dialog'
import { Redo2Icon, Undo2Icon } from 'lucide-vue-next'
import { computed, onMounted, onUnmounted, toRef } from 'vue'
import BannerFitIcon from '@/components/texture/BannerFitIcon.vue'
import BannerFolderBar from '@/components/texture/BannerFolderBar.vue'
import BannerWorkspace from '@/components/texture/BannerWorkspace.vue'
import BannerLogoColourControls from '@/components/texture/BannerLogoColourControls.vue'
import BannerPreview from '@/components/texture/BannerPreview.vue'
import { Button } from '@/components/ui/button'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import { type BoxGrip, useCoverSponsor } from '@/composables/useCoverSponsor'
import { useLogoBackdrop } from '@/composables/useLogoBackdrop'
import { fitLabel, LEVEL_CLASS } from '@/lib/bannerFit'
import type { BannerEntry, FitMode, MatchedTexture, Texture } from '@/types/index'

/** Hides old sponsors on a texture and leaves the rest of it as it is. */
const props = defineProps<{
  texture: Texture | undefined
  modPath: string
}>()

const emit = defineEmits<{
  apply: [matched: MatchedTexture[]]
  cancel: []
}>()

const { folder, banners, thumbnails, isLoading, loadError, restore, chooseFolder } =
  useBannerLibrary()

const { backdropFor } = useLogoBackdrop()

const {
  patches,
  selected,
  current,
  currentColour,
  previewUrl,
  isRendering,
  error,
  canApply,
  isApplying,
  fromOriginal,
  drag,
  ghost,
  logoQuery,
  logos,
  canPick,
  start,
  discard,
  startDrag,
  startHold,
  moveDrag,
  endDrag,
  change,
  remove,
  pickFromScreen,
  match,
  boxStyle,
  isFinding,
  notice,
  onCutout,
  canUndo,
  canRedo,
  undo,
  redo,
  moves,
  canMoveInside,
  centre,
  nudge,
} = useCoverSponsor(toRef(props, 'texture'), toRef(props, 'modPath'))

/** Ctrl+Z goes back one step, Ctrl+Shift+Z or Ctrl+Y forward. Typing in the filter keeps its own undo. */
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

function handleKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, select')) return
  const arrow = ARROWS[event.key]
  if (arrow && !(event.ctrlKey || event.metaKey || event.altKey)) {
    // One texture pixel a press, ten with Shift.
    const step = event.shiftKey ? 10 : 1
    nudge(arrow[0] * step, arrow[1] * step)
    event.preventDefault()
    return
  }
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return
  const key = event.key.toLowerCase()
  if (key === 'z' && !event.shiftKey) undo()
  else if ((key === 'z' && event.shiftKey) || key === 'y') redo()
  else return
  event.preventDefault()
}

onMounted(() => {
  start()
  restore().catch((err) => console.error('Failed to restore banner library:', err))
  window.addEventListener('keydown', handleKey)
})
onUnmounted(() => {
  window.removeEventListener('keydown', handleKey)
  discard()
})

async function handleChooseFolder() {
  const dir = await openFolderDialog({ directory: true, multiple: false })
  if (dir && !Array.isArray(dir)) await chooseFolder(dir)
}

async function handleApply() {
  const matched = await match()
  if (!matched) return
  emit('apply', [matched])
}

/** The grips on the chosen box: eight around its edge, each with the arrow it shows. */
const HANDLES: { grip: BoxGrip; place: string }[] = [
  { grip: 'nw', place: '-left-1.5 -top-1.5 cursor-nwse-resize' },
  { grip: 'n', place: 'left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize' },
  { grip: 'ne', place: '-right-1.5 -top-1.5 cursor-nesw-resize' },
  { grip: 'e', place: '-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
  { grip: 'se', place: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
  { grip: 's', place: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
  { grip: 'sw', place: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
  { grip: 'w', place: '-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
]

const MODES = [
  { whole: false, label: 'Colour block with a logo' },
  { whole: true, label: 'Whole library banner' },
]
const isWhole = computed(() => current.value?.whole === true)

const FITS: { value: FitMode; label: string; hint: string }[] = [
  { value: 'stretch', label: 'Stretch', hint: 'Squeeze the banner to the box shape' },
  { value: 'contain', label: 'Fit inside', hint: 'Keep its shape, show the colour around it' },
  { value: 'cover', label: 'Fill', hint: 'Keep its shape, fill the box and trim what overflows' },
]
const currentFit = computed(() => current.value?.fit ?? 'stretch')
const DRAGS = [
  { value: 'box', label: 'The box' },
  { value: 'banner', label: 'The picture inside' },
] as const

/** How well a picture fits the chosen box, to judge it before it is chosen. */
function fitOf(logo: BannerEntry) {
  const region = current.value?.region
  if (!region) return undefined
  return fitLabel(isWhole.value ? currentFit.value : 'contain', logo, region)
}

/** Where a drag on the chosen box goes: the box, or the picture in it when that is what is chosen. */
function holdFor(event: PointerEvent) {
  startHold(event, moves.value === 'banner' && canMoveInside.value ? 'inside' : 'move')
}

const logoPercent = computed(() => Math.round((current.value?.scale ?? 1) * 100))

defineExpose({
  backdropFor,
  BannerFolderBar,
  Button,
  emit,
  folder,
  banners,
  thumbnails,
  isLoading,
  loadError,
  patches,
  selected,
  current,
  currentColour,
  isRendering,
  error,
  canApply,
  isApplying,
  fromOriginal,
  drag,
  ghost,
  logoQuery,
  logos,
  logoPercent,
  canPick,
  startDrag,
  startHold,
  HANDLES,
  moveDrag,
  endDrag,
  change,
  remove,
  pickFromScreen,
  boxStyle,
  isFinding,
  notice,
  onCutout,
  isWhole,
  MODES,
  FITS,
  DRAGS,
  currentFit,
  fitOf,
  holdFor,
  LEVEL_CLASS,
  BannerFitIcon,
  BannerWorkspace,
  moves,
  canMoveInside,
  centre,
  BannerLogoColourControls,
  BannerPreview,
  handleChooseFolder,
  handleApply,
  Redo2Icon,
  Undo2Icon,
  canUndo,
  canRedo,
  undo,
  redo,
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-3">
    <p class="text-xs text-muted-foreground">
      Click a sign and the box fits itself, or drag a box when a click gets it wrong.
      Drag the chosen box to move it, or its white squares to resize it. Each box has its own design:
      click a box to change it. Only what is inside a box changes. Arrow keys nudge the chosen box,
      Shift for bigger steps.
    </p>

    <BannerWorkspace>
      <template #options>
        <label v-if="texture?.replacement" class="flex items-center gap-1.5 text-xs">
          <input v-model="fromOriginal" type="checkbox" />
          Start from the original, not from the banner already queued
        </label>
        <p v-if="!patches.length" class="text-xs">No box yet. Click a sign on the picture, or drag a box.</p>
        <!-- Stays in sight above the long logo list, so it is clear which box is being changed. -->
        <div v-else class="sticky top-0 z-10 flex flex-wrap gap-1 bg-background py-1" role="group" aria-label="Covers">
          <button
            v-for="(_, i) in patches"
            :key="i"
            type="button"
            class="cover-tab rounded-md border px-2 py-0.5 text-xs"
            :class="i === selected ? 'is-chosen' : ''"
            :aria-pressed="i === selected"
            @click="selected = i"
          >
            Box {{ i + 1 }}
          </button>
        </div>

        <template v-if="current">
          <div class="flex flex-wrap gap-1 text-xs" role="group" aria-label="What goes in the box">
            <button
              v-for="mode in MODES"
              :key="mode.label"
              type="button"
              class="cover-mode rounded-md border px-2 py-1"
              :class="isWhole === mode.whole ? 'is-chosen' : ''"
              :aria-pressed="isWhole === mode.whole"
              @click="change({ whole: mode.whole })"
            >
              {{ mode.label }}
            </button>
          </div>
          <div v-if="isWhole" class="opt-row" role="group" aria-label="How the banner fills the box">
            <span class="opt-label">Fit</span>
            <span class="opt-seg">
            <button
              v-for="option in FITS"
              :key="option.value"
              type="button"
              :title="option.hint"
              class="cover-fit"
              :class="currentFit === option.value ? 'is-chosen' : ''"
              :aria-pressed="currentFit === option.value"
              @click="change({ fit: option.value })"
            >
              <BannerFitIcon :mode="option.value" class="mr-1 align-[-2px]" />{{ option.label }}
            </button>
            </span>
          </div>
          <div class="opt-row" role="group" aria-label="What dragging the box moves">
            <span class="opt-label">Drag moves</span>
            <span class="flex flex-wrap items-center gap-2">
            <span class="opt-seg">
            <button
              v-for="option in DRAGS"
              :key="option.value"
              type="button"
              class="cover-drag disabled:opacity-40"
              :class="moves === option.value ? 'is-chosen' : ''"
              :aria-pressed="moves === option.value"
              :disabled="option.value === 'banner' && !canMoveInside"
              :title="option.value === 'banner' && !canMoveInside ? 'The picture fills the box exactly, so there is nothing to move. Choose Fit inside or Fill, or a smaller logo.' : undefined"
              @click="moves = option.value"
            >
              {{ option.label }}
            </button>
            </span>
            <button type="button" class="cover-centre rounded-md border px-2 py-0.5" :disabled="!canMoveInside" @click="centre">Centre</button>
            </span>
          </div>
          <p v-if="onCutout" class="cover-cutout rounded-md border p-2 text-xs" role="note">
            This spot is see-through. Only the old logo is removed and your picture takes its place,
            with no block. If part of the old logo stays, make the box a little wider.
          </p>
          <BannerLogoColourControls
            v-if="current.logoPath"
            class="text-xs"
            :model-value="current.logoColor ?? 'original'"
            @update:model-value="change({ logoColor: $event })"
          />
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <label v-if="!onCutout" class="flex items-center gap-1.5">
              Block colour
              <input
                type="color"
                class="cover-colour"
                :value="currentColour"
                @input="change({ color: ($event.target as HTMLInputElement).value })"
              />
            </label>
            <button v-if="canPick && !onCutout" type="button" class="rounded border px-2 py-0.5" @click="pickFromScreen">
              Pick from picture
            </button>
            <button v-if="!onCutout" type="button" class="cover-auto rounded border px-2 py-0.5" :disabled="!current.color" @click="change({ color: undefined })">
              Match the sign
            </button>
            <button type="button" class="cover-remove rounded border border-destructive/60 px-2 py-0.5 text-destructive" @click="remove">
              Remove box
            </button>
          </div>
          <label v-if="!isWhole" class="flex items-center gap-2 text-xs">
            Logo size
            <input
              type="range"
              min="20"
              max="100"
              class="cover-size flex-1"
              :value="logoPercent"
              :disabled="!current.logoPath"
              @change="change({ scale: Number(($event.target as HTMLInputElement).value) / 100 })"
            />
            {{ logoPercent }}%
          </label>
        </template>
      </template>

      <template v-if="current" #list>
          <BannerFolderBar
            :folder="folder"
            :banner-count="banners.length"
            :is-loading="isLoading"
            :load-error="loadError"
            @choose="handleChooseFolder"
          />
          <input v-model="logoQuery" type="search" placeholder="Filter logos" aria-label="Filter logos" class="rounded-md border bg-background px-2 py-1 text-xs" />
          <p class="text-[11px] text-muted-foreground">
            {{ isWhole ? 'The banner you choose is stretched to fill the box.' : 'A see-through PNG works best: what is behind shows through it.' }}
          </p>
          <div class="grid min-h-0 flex-1 grid-cols-2 content-start gap-1.5 overflow-y-auto pr-1">
            <button
              type="button"
              class="cover-logo rounded-md border p-1.5 text-left text-[11px]"
              :class="!current.logoPath ? 'ring-2 ring-primary' : ''"
              :aria-pressed="!current.logoPath"
              @click="change({ logoPath: undefined })"
            >
              <span class="block h-12" />
              {{ onCutout ? 'Just remove the old logo' : 'Colour only' }}
            </button>
            <button
              v-for="logo in logos"
              :key="logo.id"
              type="button"
              class="cover-logo rounded-md border p-1.5 text-left text-[11px]"
              :class="current.logoPath === logo.path ? 'ring-2 ring-primary' : ''"
              :aria-pressed="current.logoPath === logo.path"
              @click="change({ logoPath: logo.path })"
            >
              <span class="flex h-12 items-center justify-center rounded bg-checkerboard" :class="backdropFor(thumbnails[logo.id])">
                <img v-if="thumbnails[logo.id]" :src="thumbnails[logo.id]" alt="" class="max-h-full max-w-full object-contain" />
              </span>
              <span class="block truncate">{{ logo.name }}</span>
              <span v-if="fitOf(logo)" class="cover-fit-label block font-mono text-[9.5px]" :class="LEVEL_CLASS[fitOf(logo)!.level]">{{ fitOf(logo)!.text }}</span>
            </button>
          </div>
      </template>

      <template #preview>
        <BannerPreview
          v-if="texture"
          class="cover-preview"
          :texture="texture"
          :preview-url="previewUrl"
          :is-rendering="isRendering"
          :error="error"
          no-actual
          :default-split="100"
          max-height="min(72vh, 900px)"
        >
          <template #frame>
            <div
              class="cover-stage absolute inset-0 cursor-crosshair select-none"
              style="touch-action: none"
              aria-label="Picture of the texture, click or drag to cover a sponsor"
              @pointerdown="startDrag"
              @pointermove="moveDrag"
              @pointerup="endDrag"
            >
              <span
                v-for="(patch, i) in patches"
                :key="i"
                class="cover-box pointer-events-none absolute"
                :class="i === selected ? 'outline-2 outline-dashed outline-primary' : 'outline-1 outline-dashed outline-white/70'"
                :style="boxStyle(patch.region)"
              >
                <span class="absolute left-0 top-0 bg-black/70 px-1 text-[10px] leading-4 text-white">{{ i + 1 }}</span>
                <template v-if="i === selected">
                  <span
                    class="cover-move pointer-events-auto absolute inset-0"
                    :class="moves === 'banner' && canMoveInside ? 'cursor-grab' : 'cursor-move'"
                    @pointerdown.stop="holdFor"
                  />
                  <span
                    v-for="handle in HANDLES"
                    :key="handle.grip"
                    class="cover-grip pointer-events-auto absolute h-3 w-3 border border-black bg-white"
                    :class="handle.place"
                    @pointerdown.stop="startHold($event, handle.grip)"
                  />
                </template>
              </span>
              <span v-if="ghost" class="pointer-events-none absolute border-2 border-dashed border-white outline outline-1 outline-black" :style="boxStyle(ghost)" />
            </div>
          </template>
        </BannerPreview>
        <p class="mt-1 text-[11px] text-muted-foreground" role="status">{{ isFinding ? 'Looking for the sign…' : isRendering ? 'Drawing…' : (notice ?? '') }}</p>
      </template>
    </BannerWorkspace>

    <div class="flex items-center justify-end gap-2">
      <Button size="icon-sm" variant="outline" class="cover-undo" :disabled="!canUndo" aria-label="Undo" title="Undo the last change (Ctrl+Z)" @click="undo">
        <Undo2Icon :size="14" />
      </Button>
      <Button size="icon-sm" variant="outline" class="cover-redo" :disabled="!canRedo" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" @click="redo">
        <Redo2Icon :size="14" />
      </Button>
      <span class="flex-1" />
      <Button size="sm" variant="ghost" @click="emit('cancel')">Cancel</Button>
      <Button size="sm" class="cover-apply" :disabled="!canApply || isApplying" @click="handleApply">Use on this texture</Button>
    </div>
  </div>
</template>

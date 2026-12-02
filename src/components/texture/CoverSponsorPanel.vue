<script setup lang="ts">
import { open as openFolderDialog } from '@tauri-apps/plugin-dialog'
import { computed, onMounted, onUnmounted, toRef } from 'vue'
import BannerFolderBar from '@/components/texture/BannerFolderBar.vue'
import BannerLogoColourControls from '@/components/texture/BannerLogoColourControls.vue'
import { Button } from '@/components/ui/button'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import { useCoverSponsor } from '@/composables/useCoverSponsor'
import { useLogoBackdrop } from '@/composables/useLogoBackdrop'
import type { MatchedTexture, Texture } from '@/types/index'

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
} = useCoverSponsor(toRef(props, 'texture'), toRef(props, 'modPath'))

onMounted(() => {
  start()
  restore().catch((err) => console.error('Failed to restore banner library:', err))
})
onUnmounted(discard)

const shown = computed(() => previewUrl.value ?? props.texture?.previewUrl)

async function handleChooseFolder() {
  const dir = await openFolderDialog({ directory: true, multiple: false })
  if (dir && !Array.isArray(dir)) await chooseFolder(dir)
}

async function handleApply() {
  const matched = await match()
  if (!matched) return
  emit('apply', [matched])
}

const MODES = [
  { whole: false, label: 'Colour block with a logo' },
  { whole: true, label: 'Whole library banner' },
]
const isWhole = computed(() => current.value?.whole === true)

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
  shown,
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
  BannerLogoColourControls,
  handleChooseFolder,
  handleApply,
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-3">
    <p class="text-xs text-muted-foreground">
      Click a plain part of a sign and the box fits itself, or drag a box when a click gets it wrong.
      Each box has its own design: click a box to change it. Only what is inside a box changes.
    </p>

    <div class="grid flex-1 min-h-0 gap-4 overflow-y-auto md:overflow-hidden md:grid-cols-[minmax(0,1fr)_360px]">
      <div class="flex min-h-0 min-w-0 flex-col items-center gap-1" style="container-type: size">
        <div
          v-if="texture"
          class="cover-stage relative cursor-crosshair select-none bg-checkerboard"
          style="touch-action: none"
          :style="{
            aspectRatio: `${texture.width} / ${texture.height}`,
            width: `min(100cqw, ${(96 * texture.width) / texture.height}cqh)`,
          }"
          aria-label="Picture of the texture, click or drag to cover a sponsor"
          @pointerdown="startDrag"
          @pointermove="moveDrag"
          @pointerup="endDrag"
        >
          <img v-if="shown" :src="shown" :alt="texture.name" class="absolute inset-0 h-full w-full" draggable="false" />
          <span
            v-for="(patch, i) in patches"
            :key="i"
            class="cover-box pointer-events-none absolute"
            :class="i === selected ? 'outline-2 outline-dashed outline-primary' : ''"
            :style="boxStyle(patch.region)"
          />
          <span v-if="ghost" class="pointer-events-none absolute border-2 border-dashed border-white outline outline-1 outline-black" :style="boxStyle(ghost)" />
        </div>
        <p class="text-[11px] text-muted-foreground" role="status">{{ isFinding ? 'Looking for the sign…' : isRendering ? 'Drawing…' : (notice ?? '') }}</p>
      </div>

      <div class="flex min-h-0 min-w-0 flex-col gap-2 md:overflow-y-auto md:pr-1">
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
            :class="i === selected ? 'bg-primary text-primary-foreground' : ''"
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
              :class="isWhole === mode.whole ? 'bg-primary text-primary-foreground' : ''"
              :aria-pressed="isWhole === mode.whole"
              @click="change({ whole: mode.whole })"
            >
              {{ mode.label }}
            </button>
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
            <button type="button" class="cover-remove rounded border px-2 py-0.5" @click="remove">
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
          <div class="grid grid-cols-2 gap-1.5">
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
            </button>
          </div>
        </template>
      </div>
    </div>

    <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
    <div class="flex items-center justify-end gap-2">
      <button type="button" class="text-xs text-muted-foreground underline" @click="emit('cancel')">Cancel</button>
      <Button size="sm" class="cover-apply" :disabled="!canApply || isApplying" @click="handleApply">Use on this texture</Button>
    </div>
  </div>
</template>

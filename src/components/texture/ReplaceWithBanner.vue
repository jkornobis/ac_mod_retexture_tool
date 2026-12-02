<script setup lang="ts">
import { open as openFolderDialog } from '@tauri-apps/plugin-dialog'
import { computed, onMounted, onUnmounted, ref, toRef, watch } from 'vue'
import BannerFolderBar from '@/components/texture/BannerFolderBar.vue'
import BannerGrid from '@/components/texture/BannerGrid.vue'
import BannerLogoColourControls from '@/components/texture/BannerLogoColourControls.vue'
import BannerParts from '@/components/texture/BannerParts.vue'
import BannerPreview from '@/components/texture/BannerPreview.vue'
import { Button } from '@/components/ui/button'
import { resetBoards, useBannerLibrary } from '@/composables/useBannerLibrary'
import { useBannerPreview } from '@/composables/useBannerPreview'
import { useLogoBackdrop } from '@/composables/useLogoBackdrop'
import { useTextures } from '@/composables/useTextures'
import { DEFAULT_BANNER_SETTINGS } from '@/lib/bannerLibraryStore'
import { sameRegion } from '@/lib/bannerParts'
import { previewReplacementImage } from '@/lib/tauri'
import type {
  BannerEntry,
  BannerSettings,
  FitMode,
  LogoColor,
  MatchedTexture,
  Texture,
  TextureRegion,
} from '@/types/index'

/** Uses a banner from the library as it is: pick it, choose how it fits, apply it. */
const props = defineProps<{
  /** The first is the one previewed; with several, each gets the banner at its own size. */
  textures: Texture[]
  modPath: string
  /** A banner to start on, such as the one just made in the Studio. */
  startPath?: string
}>()

const emit = defineEmits<{
  apply: [matched: MatchedTexture[]]
  cancel: []
}>()

const FITS: { value: FitMode; label: string }[] = [
  { value: 'stretch', label: 'Stretch' },
  { value: 'contain', label: 'Fit inside' },
  { value: 'cover', label: 'Fill' },
]
const BEHIND_DARK_LOGO = '#ffffff'
const BEHIND_LIGHT_LOGO = '#111111'

const {
  folder,
  settings,
  updateSettings,
  banners,
  thumbnails,
  isLoading,
  loadError,
  restore,
  chooseFolder,
  boards,
  part,
  findBoards,
  cutBoard,
  restoreBoards,
  keepPart,
  staged,
  cutoutId,
  keepShape,
  rankedFor,
  matchesFor,
  render,
  discardPreviews,
} = useBannerLibrary()
const { textures: modTextures } = useTextures()
const { backdropFor } = useLogoBackdrop()

const fit = ref<FitMode>('stretch')
const chosenColour = ref<string | undefined>(undefined)
const keepSeeThrough = ref(true)
const logoColor = ref<LogoColor>('original')
const query = ref('')
const applyError = ref<string | undefined>(undefined)
const isApplying = ref(false)

const texture = computed(() => props.textures[0])
const picked = ref<BannerEntry | undefined>(undefined)

// A white logo would vanish on the usual white, so it starts on black.
const colour = computed(() => {
  if (chosenColour.value) return chosenColour.value
  const behind = picked.value && backdropFor(thumbnails.value[picked.value.id])
  // What matters is how the logo looks after its colours are changed.
  const turned = logoColor.value === 'inverted' && behind === 'logo-on-light'
  const isLight =
    logoColor.value === 'white' ||
    turned ||
    (logoColor.value === 'original' && behind === 'logo-on-dark')
  return isLight ? BEHIND_LIGHT_LOGO : BEHIND_DARK_LOGO
})

// The banner is used as it was made: none of the Studio's current flag, folds or lines are added.
const look = computed<BannerSettings>(() => ({
  ...DEFAULT_BANNER_SETTINGS,
  fit: fit.value,
  logoColor: logoColor.value,
  backdrop: colour.value,
  keepStockTransparency: keepSeeThrough.value,
}))

const { selected, rendered, previewUrl, isRendering, error, clear } = useBannerPreview(
  texture,
  toRef(props, 'modPath'),
  look,
)
watch(selected, (banner) => (picked.value = banner))

const ranked = computed(() => (texture.value ? rankedFor(texture.value).map((r) => r.banner) : []))
const shown = computed(() => {
  const wanted = query.value.trim().toLowerCase()
  return wanted ? ranked.value.filter((b) => b.name.toLowerCase().includes(wanted)) : ranked.value
})
const hasParts = computed(() => props.textures.length === 1 && boards.value.length > 1)
const isCutout = computed(() => cutoutId.value === texture.value?.id)
const onlyKept = computed(() => hasParts.value && !selected.value && !!staged.value)
const canApply = computed(
  () =>
    (rendered.value !== undefined || onlyKept.value) &&
    !isRendering.value &&
    !isRebuilding.value &&
    !isApplying.value,
)

const slashed = (path: string) => path.split('\\').join('/')
const samePath = (a: string, b: string) => slashed(a) === slashed(b)

// A whole texture is never previewed empty: the banner just made, else the one used last, else
// the closest. On a sheet with several parts nothing goes on a part until it is picked.
watch(
  ranked,
  (list) => {
    if (selected.value || list.length === 0 || hasParts.value) return
    const wanted = props.startPath
    selected.value =
      (wanted ? list.find((b) => samePath(b.path, wanted)) : undefined) ??
      list.find((b) => b.id === settings.value.lastLogoId) ??
      list[0]
  },
  { immediate: true },
)

/** What was kept on each part, so that one can be taken off again and a part shows its own. */
interface Kept {
  region: TextureRegion
  banner: BannerEntry
  look: BannerSettings
}
const keptLooks = ref<Kept[]>([])
const stagedUrl = ref<string | undefined>(undefined)
const isRebuilding = ref(false)

watch(
  () => staged.value?.path,
  async (path) => {
    stagedUrl.value = undefined
    if (!path) return
    const url = await previewReplacementImage(path)
    if (staged.value?.path === path) stagedUrl.value = url
  },
)
// With no banner on the current part, the picture is what the kept parts add up to.
const shownUrl = computed(() => (selected.value ? previewUrl.value : stagedUrl.value))
// Cutting a part or resetting the cuts drops what was kept there.
watch(
  () => staged.value?.parts,
  (parts) => {
    keptLooks.value = keptLooks.value.filter((k) =>
      (parts ?? []).some((p) => sameRegion(p, k.region)),
    )
  },
)

function pick(banner: BannerEntry) {
  // A second click on the chosen banner takes it off the part again.
  if (hasParts.value && selected.value?.id === banner.id) {
    clear()
    return
  }
  selected.value = banner
  chosenColour.value = undefined
  logoColor.value = 'original'
  updateSettings({ lastLogoId: banner.id }).catch((err) =>
    console.error('Failed to save banner settings:', err),
  )
}

// Each part shows its own choice: what was kept on it, or nothing yet.
function pickPart(region: TextureRegion | undefined) {
  if (sameRegion(part.value, region)) return
  clear()
  part.value = region
  const kept = keptLooks.value.find((k) => sameRegion(k.region, region))
  if (!kept) return
  fit.value = kept.look.fit
  logoColor.value = kept.look.logoColor
  chosenColour.value = kept.look.backdrop
  keepSeeThrough.value = kept.look.keepStockTransparency
  selected.value = kept.banner
}

/** Draws the kept parts again from the start, without the one taken off. */
async function takeOff(region: TextureRegion) {
  const tex = texture.value
  if (!tex) return
  const others = keptLooks.value.filter((k) => !sameRegion(k.region, region))
  clear()
  isRebuilding.value = true
  try {
    staged.value = undefined
    for (const kept of others) {
      part.value = kept.region
      await keepPart(await render(tex, kept.banner, props.modPath, kept.look))
    }
    keptLooks.value = others
  } finally {
    part.value = region
    isRebuilding.value = false
  }
}

async function handleLeave() {
  const here = part.value
  if (!here || isRebuilding.value) return
  applyError.value = undefined
  if (keptLooks.value.some((k) => sameRegion(k.region, here))) {
    try {
      await takeOff(here)
    } catch (err) {
      applyError.value = String(err)
      return
    }
  } else {
    clear()
  }
  const next = boards.value[boards.value.findIndex((b) => sameRegion(b, here)) + 1]
  if (next) pickPart(next)
}

// Keeping a part adds it to the result, then moves on to the next sign not kept yet.
async function handleKeepPart() {
  if (!rendered.value || !part.value || !selected.value) return
  applyError.value = undefined
  const choice = { region: part.value, banner: selected.value, look: { ...look.value } }
  try {
    await keepPart(rendered.value)
    keptLooks.value = [
      ...keptLooks.value.filter((k) => !sameRegion(k.region, choice.region)),
      choice,
    ]
  } catch (err) {
    applyError.value = String(err)
    return
  }
  const kept = staged.value?.parts ?? []
  const here = boards.value.findIndex((b) => sameRegion(b, part.value))
  const ordered = [...boards.value.slice(here + 1), ...boards.value.slice(0, here)]
  const next = ordered.find((b) => !b.plain && !kept.some((k) => sameRegion(k, b)))
  if (next) pickPart(next)
}

async function handleApply() {
  if (!canApply.value || !texture.value) return
  applyError.value = undefined
  isApplying.value = true
  try {
    if (!selected.value || !rendered.value) {
      // Nothing on the current part: the kept parts are the result.
      const path = staged.value?.path
      if (!path) return
      emit('apply', [
        {
          texture: texture.value,
          sourcePath: path,
          previewUrl: await previewReplacementImage(path),
          sourceWidth: texture.value.width,
          sourceHeight: texture.value.height,
          hasDimensionMismatch: false,
        },
      ])
      return
    }
    const ready = { textureId: texture.value.id, rendered: rendered.value }
    const matched = await matchesFor(
      props.textures,
      selected.value,
      props.modPath,
      ready,
      look.value,
    )
    emit('apply', matched)
  } catch (err) {
    applyError.value = String(err)
  } finally {
    isApplying.value = false
  }
}

async function handleChooseFolder() {
  const dir = await openFolderDialog({ directory: true, multiple: false })
  if (dir && !Array.isArray(dir)) await chooseFolder(dir)
}

onMounted(() => {
  resetBoards()
  restore().catch((err) => console.error('Failed to restore banner library:', err))
  if (!texture.value || props.textures.length !== 1) return
  findBoards(texture.value, props.modPath, modTextures.value)
    .then(() => {
      // A sheet that packs several signs starts on its first one.
      if (boards.value.length <= 1) return
      // Only a banner just made in the Studio is already on the first part.
      if (!props.startPath) clear()
      part.value = boards.value.find((b) => !b.plain) ?? boards.value[0]
    })
    .catch((err) => console.error('Failed to look for boards:', err))
})

onUnmounted(() => {
  clear()
  resetBoards()
  discardPreviews()
})

defineExpose({
  BannerFolderBar,
  BannerGrid,
  BannerLogoColourControls,
  logoColor,
  BannerParts,
  BannerPreview,
  Button,
  FITS,
  folder,
  banners,
  thumbnails,
  isLoading,
  loadError,
  boards,
  part,
  staged,
  cutBoard,
  restoreBoards,
  keepShape,
  fit,
  colour,
  chosenColour,
  keepSeeThrough,
  query,
  applyError,
  texture,
  selected,
  previewUrl,
  isRendering,
  error,
  shown,
  hasParts,
  isCutout,
  canApply,
  pick,
  pickPart,
  handleKeepPart,
  handleLeave,
  shownUrl,
  onlyKept,
  handleApply,
  handleChooseFolder,
  emit,
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-3">
    <div class="grid min-h-0 flex-1 gap-4 overflow-y-auto md:overflow-hidden md:grid-cols-[minmax(0,3fr)_minmax(340px,2fr)]">
      <div class="flex min-h-0 min-w-0 flex-col gap-2">
        <div class="flex flex-wrap items-center gap-3">
          <BannerFolderBar
            :folder="folder"
            :banner-count="banners.length"
            :is-loading="isLoading"
            :load-error="loadError"
            @choose="handleChooseFolder"
          />
          <span class="flex-1" />
          <input
            v-if="banners.length"
            v-model="query"
            type="search"
            placeholder="Filter by name"
            aria-label="Filter banners by name"
            class="w-56 rounded-md border bg-background px-2 py-1 text-xs"
          />
        </div>
        <p v-if="banners.length && !shown.length" class="text-xs text-muted-foreground">No banner has that name.</p>
        <p v-else-if="shown.length" class="text-[11px] text-muted-foreground">Shapes closest to this texture come first.</p>
        <BannerGrid
          v-if="texture && shown.length"
          large
          :banners="shown"
          :thumbnails="thumbnails"
          :selected-id="selected?.id"
          :texture="texture"
          :fit="fit"
          @select="pick($event)"
        />
      </div>

      <div class="flex min-w-0 flex-col gap-3 md:min-h-0 md:overflow-y-auto md:pr-1">
        <!-- The bar stays in sight while the column scrolls, so a part is never hunted for. -->
        <div v-if="hasParts && texture" class="sticky top-0 z-10 bg-background">
          <BannerParts
            only="bar"
            :texture="texture"
            :boards="boards"
            :selected="part"
            :kept="staged?.parts"
            :can-keep="canApply"
            @select="pickPart($event)"
            @keep="handleKeepPart"
            @leave="handleLeave"
          />
          <p v-if="!selected" class="parts-empty px-1 py-1 text-[11px] text-muted-foreground">
            No banner on this part. Pick one, or go to another part.
          </p>
        </div>
        <BannerPreview
          v-if="texture && (selected || hasParts)"
          :max-height="hasParts ? 'min(50vh, 560px)' : undefined"
          :texture="texture"
          :preview-url="shownUrl"
          :is-rendering="isRendering"
          :error="error ?? applyError"
        />
        <p v-else class="text-xs text-muted-foreground">Choose the folder that holds your banners to see one here.</p>

        <div class="flex flex-wrap items-center gap-2 text-xs" role="group" aria-label="How the banner fits">
          <span class="text-muted-foreground">Fit</span>
          <button
            v-for="option in FITS"
            :key="option.value"
            type="button"
            class="replace-fit rounded-md border px-2 py-0.5"
            :class="fit === option.value ? 'bg-primary text-primary-foreground' : ''"
            :aria-pressed="fit === option.value"
            @click="fit = option.value"
          >
            {{ option.label }}
          </button>
          <label class="ml-2 flex items-center gap-1.5">
            Background
            <input
              type="color"
              class="replace-colour"
              :value="colour"
              @change="chosenColour = ($event.target as HTMLInputElement).value"
            />
          </label>
        </div>
        <BannerLogoColourControls v-model="logoColor" class="text-xs" />
        <label class="flex items-center gap-1.5 text-xs">
          <input v-model="keepSeeThrough" type="checkbox" />
          Keep the texture's see-through areas
        </label>

        <div v-if="isCutout" class="space-y-1 rounded-md border p-2 text-xs" role="note">
          <p>This logo is cut out, so your banner brings its own shape.</p>
          <label class="flex items-center gap-1.5">
            <input v-model="keepShape" type="checkbox" />
            Keep the old shape instead
          </label>
        </div>

        <section v-if="hasParts && texture" class="space-y-2" aria-label="Sheet map">
          <h3 class="text-sm font-semibold">Sheet map</h3>
          <BannerParts
            only="map"
            :texture="texture"
            :boards="boards"
            :selected="part"
            :kept="staged?.parts"
            @select="pickPart($event)"
            @cut="cutBoard"
            @restore="restoreBoards"
          />
        </section>
      </div>
    </div>

    <div class="flex items-center justify-end gap-3">
      <button type="button" class="text-xs text-muted-foreground underline" @click="emit('cancel')">Cancel</button>
      <Button size="sm" class="replace-apply" :disabled="!canApply" @click="handleApply">
        {{ textures.length > 1 ? `Use on ${textures.length} textures` : onlyKept ? 'Use the kept parts' : 'Use this banner' }}
      </Button>
    </div>
  </div>
</template>

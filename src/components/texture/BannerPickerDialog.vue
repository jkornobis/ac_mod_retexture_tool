<script setup lang="ts">
import { open as openFolderDialog } from '@tauri-apps/plugin-dialog'
import { computed, onMounted, onUnmounted, ref, toRef, watch } from 'vue'
import BannerActions from '@/components/texture/BannerActions.vue'
import BannerBackgroundControls from '@/components/texture/BannerBackgroundControls.vue'
import BannerClothControls from '@/components/texture/BannerClothControls.vue'
import BannerFolderBar from '@/components/texture/BannerFolderBar.vue'
import BannerGuide from '@/components/texture/BannerGuide.vue'
import BannerGrid from '@/components/texture/BannerGrid.vue'
import BannerLayerPlacement from '@/components/texture/BannerLayerPlacement.vue'
import BannerLogoColourControls from '@/components/texture/BannerLogoColourControls.vue'
import BannerLogoStrip from '@/components/texture/BannerLogoStrip.vue'
import BannerLogoDirection from '@/components/texture/BannerLogoDirection.vue'
import BannerLooks from '@/components/texture/BannerLooks.vue'
import BannerOptionsControls from '@/components/texture/BannerOptionsControls.vue'
import BannerPanSurface from '@/components/texture/BannerPanSurface.vue'
import BannerPreview from '@/components/texture/BannerPreview.vue'
import BannerStep from '@/components/texture/BannerStep.vue'
import BannerWorkspace from '@/components/texture/BannerWorkspace.vue'
import BannerThemeControls from '@/components/texture/BannerThemeControls.vue'
import BannerTutorial from '@/components/texture/BannerTutorial.vue'
import { resetBannerHistory, useBannerLibrary } from '@/composables/useBannerLibrary'
import { useBannerLooks } from '@/composables/useBannerLooks'
import { useBannerPreview } from '@/composables/useBannerPreview'
import { DEFAULT_BANNER_SETTINGS } from '@/lib/bannerLibraryStore'
import { freeSpace } from '@/lib/bannerPan'
import { STEP_KEYS, type StepName } from '@/lib/bannerLooks'
import type { BannerEntry, BannerSettings, Texture } from '@/types/index'

/** The Studio: design a banner for the library, with every control, on a size of its own. */
const props = defineProps<{
  /** One stand-in texture, so a banner can be drawn at a size. */
  textures: Texture[]
  modPath: string
}>()

const emit = defineEmits<{
  resize: [size: { width: number; height: number }]
  /** A banner made here was kept in the library, at this path. */
  saved: [path: string]
}>()

const {
  folder,
  settings,
  updateSettings,
  undo,
  redo,
  canUndo,
  canRedo,
  banners,
  thumbnails,
  isLoading,
  loadError,
  restore,
  chooseFolder,
  rankedFor,
  saveToLibrary,
  discardPreviews,
} = useBannerLibrary()
const { load: loadLooks } = useBannerLooks()

const texture = computed(() => props.textures[0])
const { selected, rendered, previewUrl, isRendering, error, clear } = useBannerPreview(
  texture,
  toRef(props, 'modPath'),
)

const openStep = ref<StepName | undefined>('background')
const applyError = ref<string | undefined>(undefined)
const savedNotice = ref<string | undefined>(undefined)
const showHint = computed(() => !settings.value.tutorialSeen)

function closeHint() {
  updateSettings({ tutorialSeen: true }).catch((err) =>
    console.error('Failed to save banner settings:', err),
  )
}

const ranked = computed(() => (texture.value ? rankedFor(texture.value).map((r) => r.banner) : []))
const canApply = computed(() => rendered.value !== undefined && !isRendering.value)

const isTall = computed(() => (texture.value?.height ?? 0) > (texture.value?.width ?? 0))
// The flag is laid flat on a tall texture only when the user has not switched turning off.
const effectiveTurn = computed(() => (isTall.value ? (settings.value.turn ?? 'none') : 'none'))

// A turned flag is composed lying flat, and that is the picture the logo is dragged on.
const composed = computed(() => {
  const tex = texture.value
  if (!tex) return undefined
  return effectiveTurn.value !== 'none' && isTall.value
    ? { width: tex.height, height: tex.width }
    : { width: tex.width, height: tex.height }
})
const room = computed(() => {
  const logo = selected.value
  const size = composed.value
  if (!logo || !size) return { x: 0, y: 0 }
  return freeSpace(logo, size, settings.value.fit, settings.value.scalePercent / 100)
})

function placeLogo(x: number, y: number) {
  updateSettings({ alignX: x, alignY: y }).catch((err) =>
    console.error('Failed to save banner settings:', err),
  )
}

const STUDIO_SIZES = [
  { label: 'Wide', width: 2048, height: 256 },
  { label: 'Standard', width: 1024, height: 256 },
  { label: 'Small', width: 512, height: 128 },
  { label: 'Tall', width: 256, height: 1024 },
  { label: 'Square', width: 1024, height: 1024 },
]

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const backgroundSummary = computed(() => {
  const base =
    settings.value.theme === 'pattern'
      ? `${sentence(settings.value.pattern)} pattern`
      : `Colour ${settings.value.backdrop}`
  const lines = settings.value.lines
  return lines && lines !== 'none' ? `${base}, ${lines} lines` : base
})
const flagSummary = computed(
  () => settings.value.backgroundPath?.split(/[\\/]/).pop() ?? 'None, only the background',
)
const clothSummary = computed(() => {
  if (!settings.value.clothOn) return 'Flat, no folds'
  return `${sentence(settings.value.clothStyle)} folds`
})
const logoSummary = computed(() => {
  const name = selected.value?.name ?? 'No logo yet'
  const color = settings.value.logoColor
  return color && color !== 'original' ? `${name}, ${color}` : name
})
const optionsSummary = computed(() =>
  isTall.value ? 'Transparency, turning the tall flag' : 'Transparency',
)

// A step is changed when anything it owns differs from what a fresh banner starts with.
function isChanged(step: StepName) {
  return STEP_KEYS[step].some((key) => settings.value[key] !== DEFAULT_BANNER_SETTINGS[key])
}

function resetStep(step: StepName) {
  const fresh: Partial<BannerSettings> = {}
  for (const key of STEP_KEYS[step]) Object.assign(fresh, { [key]: DEFAULT_BANNER_SETTINGS[key] })
  updateSettings(fresh).catch((err) => console.error('Failed to save banner settings:', err))
}

function pickLogo(banner: BannerEntry) {
  selected.value = banner
  updateSettings({ lastLogoId: banner.id }).catch((err) =>
    console.error('Failed to save banner settings:', err),
  )
}

// Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) step back and forward through the options.
function handleKeydown(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey)) return
  const key = e.key.toLowerCase()
  if (key === 'z' && !e.shiftKey) undo()
  else if ((key === 'z' && e.shiftKey) || key === 'y') redo()
  else return
  e.preventDefault()
}

function toggleStep(step: StepName) {
  openStep.value = openStep.value === step ? undefined : step
}

// The preview is never empty: the closest banner is picked until the user picks another.
watch(
  ranked,
  () => {
    if (selected.value || ranked.value.length === 0) return
    // The logo used last comes first, so a set of flags can be dressed with one logo.
    selected.value = ranked.value.find((b) => b.id === settings.value.lastLogoId) ?? ranked.value[0]
  },
  { immediate: true },
)

// Without a library there is nothing to preview, so the Logo step shows how to add one.
watch(
  folder,
  () => {
    openStep.value = folder.value ? 'background' : 'logo'
  },
  { immediate: true },
)

async function handleChooseFolder() {
  const dir = await openFolderDialog({ directory: true, multiple: false })
  if (dir && !Array.isArray(dir)) await chooseFolder(dir)
}

async function handleSave() {
  if (!rendered.value) return
  applyError.value = undefined
  try {
    const path = await saveToLibrary(rendered.value)
    savedNotice.value = `Saved to your library: ${path}`
    emit('saved', path)
  } catch (err) {
    applyError.value = String(err)
  }
}

onMounted(() => {
  savedNotice.value = undefined
  resetBannerHistory()
  loadLooks().catch((err) => console.error('Failed to load saved looks:', err))
  restore().catch((err) => console.error('Failed to restore banner library:', err))
})
onUnmounted(() => {
  clear()
  discardPreviews()
})

const title = 'Banner Studio'
const description = 'Design a banner and save it to your library. It will be there for any texture.'

defineExpose({
  BannerGuide,
  BannerLayerPlacement,
  BannerLogoColourControls,
  BannerLogoDirection,
  BannerLogoStrip,
  BannerLooks,
  BannerOptionsControls,
  BannerBackgroundControls,
  BannerThemeControls,
  BannerWorkspace,
  BannerTutorial,
  BannerActions,
  BannerClothControls,
  BannerStep,
  BannerFolderBar,
  BannerGrid,
  BannerPreview,
  title,
  description,
  folder,
  settings,
  banners,
  thumbnails,
  isLoading,
  loadError,
  texture,
  ranked,
  selected,
  previewUrl,
  isRendering,
  error,
  canApply,
  STUDIO_SIZES,
  composed,
  room,
  placeLogo,
  BannerPanSurface,
  applyError,
  handleChooseFolder,
  handleSave,
  savedNotice,
  showHint,
  closeHint,
  openStep,
  backgroundSummary,
  flagSummary,
  clothSummary,
  logoSummary,
  optionsSummary,
  isTall,
  effectiveTurn,
  toggleStep,
  pickLogo,
  handleKeydown,
  undo,
  redo,
  canUndo,
  canRedo,
  isChanged,
  resetStep,
})
</script>

<template>
  <div
    class="banner-dialog flex h-full min-h-0 flex-col gap-3 overflow-hidden p-4"
    @keydown="handleKeydown"
  >
    <div class="flex items-start gap-2">
      <div class="flex-1 space-y-1">
        <h2 class="text-lg font-semibold leading-none">{{ title }}</h2>
        <p class="text-xs text-muted-foreground">{{ description }}</p>
      </div>
      <BannerGuide section="studio" />
    </div>

    <BannerTutorial v-if="showHint" @close="closeHint" />

    <BannerWorkspace>
      <template #options>
        <div class="opt-row items-start" role="group" aria-label="Size of the banner">
          <span class="opt-label pt-0.5">Design at</span>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="size in STUDIO_SIZES"
              :key="size.label"
              type="button"
              class="rounded border px-2 py-0.5 text-[11px]"
              :aria-pressed="texture?.width === size.width && texture?.height === size.height"
              @click="emit('resize', { width: size.width, height: size.height })"
            >
              {{ size.label }} {{ size.width }}×{{ size.height }}
            </button>
          </div>
        </div>
        <BannerLooks />

        <BannerStep
          title="Background"
          :summary="backgroundSummary"
          :open="openStep === 'background'"
          :changed="isChanged('background')"
          @toggle="toggleStep('background')"
          @reset="resetStep('background')"
        >
          <p>Sets the colour or pattern behind everything.</p>
          <BannerThemeControls />
        </BannerStep>

        <BannerStep
          title="Flag or picture"
          :summary="flagSummary"
          :open="openStep === 'flag'"
          :changed="isChanged('flag')"
          @toggle="toggleStep('flag')"
          @reset="resetStep('flag')"
        >
          <p>Lay a flag or picture over the background, then place it.</p>
          <BannerBackgroundControls />
          <BannerLayerPlacement v-if="settings.backgroundPath" layer="flag" />
        </BannerStep>

        <BannerStep
          title="Logo"
          :summary="logoSummary"
          :open="openStep === 'logo'"
          :changed="isChanged('logo')"
          @toggle="toggleStep('logo')"
          @reset="resetStep('logo')"
        >
          <p>Pick your logo. Shapes closest to this texture come first.</p>
          <BannerFolderBar
            :folder="folder"
            :banner-count="banners.length"
            :is-loading="isLoading"
            :load-error="loadError"
            @choose="handleChooseFolder"
          />
          <BannerGrid
            v-if="texture"
            :banners="ranked"
            :thumbnails="thumbnails"
            :selected-id="selected?.id"
            :texture="texture"
            :fit="settings.fit"
            @select="pickLogo($event)"
          />
          <div class="border-t pt-2 space-y-2">
            <BannerLogoColourControls />
            <BannerLogoDirection />
            <BannerLayerPlacement layer="logo" />
          </div>
        </BannerStep>

        <BannerStep
          title="Fabric folds"
          :summary="clothSummary"
          :open="openStep === 'cloth'"
          :changed="isChanged('cloth')"
          @toggle="toggleStep('cloth')"
          @reset="resetStep('cloth')"
        >
          <p>Soft shading over everything, so the banner looks like cloth.</p>
          <BannerClothControls />
        </BannerStep>

        <BannerStep
          title="Options"
          :summary="optionsSummary"
          :open="openStep === 'options'"
          :changed="isChanged('options')"
          @toggle="toggleStep('options')"
          @reset="resetStep('options')"
        >
          <BannerOptionsControls :is-tall="isTall" />
        </BannerStep>
      </template>
      <template #preview>
        <BannerPreview
          v-if="texture && selected"
          :texture="texture"
          :preview-url="previewUrl"
          :is-rendering="isRendering"
          :error="error ?? applyError"
          :turn="effectiveTurn"
          max-height="min(72vh, 900px)"
        >
          <template #frame>
            <BannerPanSurface
              v-if="composed"
              :size="composed"
              :room="room"
              :align="{ x: settings.alignX, y: settings.alignY }"
              @change="placeLogo"
            />
          </template>
        </BannerPreview>
        <p v-if="selected && settings.fit !== 'stretch'" class="mt-1 text-[11px] text-muted-foreground">
          Drag the picture to move the logo.
        </p>
        <p v-else class="text-xs text-muted-foreground">Add a logo folder to see your banner here.</p>
      </template>
      <template #side>
        <BannerLogoStrip
          v-if="texture && selected"
          vertical
          :banners="ranked"
          :thumbnails="thumbnails"
          :selected-id="selected.id"
          :texture="texture"
          :fit="settings.fit"
          @select="pickLogo($event)"
        />
      </template>
    </BannerWorkspace>

    <BannerActions
      :can-apply="canApply"
      save-only
      no-cancel
      :notice="savedNotice"
      :can-undo="canUndo"
      :can-redo="canRedo"
      @save="handleSave"
      @undo="undo"
      @redo="redo"
    />
  </div>
</template>

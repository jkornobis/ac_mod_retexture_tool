<script setup lang="ts">
import { open as openFolderDialog } from '@tauri-apps/plugin-dialog'
import { computed, ref, toRef, watch } from 'vue'
import BannerActions from '@/components/texture/BannerActions.vue'
import BannerBackgroundControls from '@/components/texture/BannerBackgroundControls.vue'
import BannerClothControls from '@/components/texture/BannerClothControls.vue'
import BannerFolderBar from '@/components/texture/BannerFolderBar.vue'
import BannerGrid from '@/components/texture/BannerGrid.vue'
import BannerLayerPlacement from '@/components/texture/BannerLayerPlacement.vue'
import BannerLogoColourControls from '@/components/texture/BannerLogoColourControls.vue'
import BannerLooks from '@/components/texture/BannerLooks.vue'
import BannerOptionsControls from '@/components/texture/BannerOptionsControls.vue'
import BannerPreview from '@/components/texture/BannerPreview.vue'
import BannerStep from '@/components/texture/BannerStep.vue'
import BannerThemeControls from '@/components/texture/BannerThemeControls.vue'
import BannerTutorial from '@/components/texture/BannerTutorial.vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import { useBannerLooks } from '@/composables/useBannerLooks'
import { useBannerPreview } from '@/composables/useBannerPreview'
import { DEFAULT_BANNER_SETTINGS } from '@/lib/bannerLibraryStore'
import { STEP_KEYS, type StepName } from '@/lib/bannerLooks'
import type { BannerSettings, MatchedTexture, Texture } from '@/types/index'

const props = defineProps<{
  isOpen: boolean
  textures: Texture[]
  modPath: string
}>()

const emit = defineEmits<{
  'update:isOpen': [value: boolean]
  apply: [matched: MatchedTexture[]]
}>()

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
  rankedFor,
  matchesFor,
  saveToLibrary,
  discardPreviews,
} = useBannerLibrary()
const { load: loadLooks } = useBannerLooks()

// The first texture is the one previewed and used to rank the banners.
const texture = computed(() => props.textures[0])
const { selected, rendered, previewUrl, isRendering, error, clear } = useBannerPreview(
  texture,
  toRef(props, 'modPath'),
)

const openStep = ref<StepName | undefined>('background')
const applyError = ref<string | undefined>(undefined)
const isApplying = ref(false)
const savedNotice = ref<string | undefined>(undefined)
const showHint = computed(() => !settings.value.tutorialSeen)

function closeHint() {
  updateSettings({ tutorialSeen: true }).catch((err) =>
    console.error('Failed to save banner settings:', err),
  )
}

const open = computed({
  get: () => props.isOpen,
  set: (val) => emit('update:isOpen', val),
})

const ranked = computed(() => (texture.value ? rankedFor(texture.value).map((r) => r.banner) : []))
const canApply = computed(
  () => rendered.value !== undefined && !isRendering.value && !isApplying.value,
)
const targetCount = computed(() => props.textures.length)

const isTall = computed(() => (texture.value?.height ?? 0) > (texture.value?.width ?? 0))
// The flag is laid flat on a tall texture only when the user has not switched turning off.
const effectiveTurn = computed(() => (isTall.value ? (settings.value.turn ?? 'none') : 'none'))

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

function toggleStep(step: StepName) {
  openStep.value = openStep.value === step ? undefined : step
}

// The preview is never empty: the closest banner is picked until the user picks another.
watch(
  [open, ranked],
  () => {
    if (open.value && !selected.value && ranked.value.length > 0) selected.value = ranked.value[0]
  },
  { immediate: true },
)

// Without a library there is nothing to preview, so the Logo step shows how to add one.
watch([open, folder], () => {
  openStep.value = open.value && !folder.value ? 'logo' : 'background'
})

async function handleChooseFolder() {
  const dir = await openFolderDialog({ directory: true, multiple: false })
  if (dir && !Array.isArray(dir)) await chooseFolder(dir)
}

async function handleApply() {
  if (!selected.value || !rendered.value || !texture.value) return
  applyError.value = undefined
  isApplying.value = true
  try {
    const ready = { textureId: texture.value.id, rendered: rendered.value }
    emit('apply', await matchesFor(props.textures, selected.value, props.modPath, ready))
    open.value = false
  } catch (err) {
    applyError.value = String(err)
  } finally {
    isApplying.value = false
  }
}

async function handleSave() {
  if (!rendered.value) return
  applyError.value = undefined
  try {
    const path = await saveToLibrary(rendered.value)
    savedNotice.value = `Saved to your library: ${path}`
  } catch (err) {
    applyError.value = String(err)
  }
}

watch(open, (val) => {
  if (val) {
    savedNotice.value = undefined
    loadLooks().catch((err) => console.error('Failed to load saved looks:', err))
    restore().catch((err) => console.error('Failed to restore banner library:', err))
    return
  }
  clear()
  discardPreviews()
})

defineExpose({
  BannerLayerPlacement,
  BannerLogoColourControls,
  BannerLooks,
  BannerOptionsControls,
  BannerBackgroundControls,
  BannerThemeControls,
  BannerTutorial,
  BannerActions,
  BannerClothControls,
  BannerStep,
  BannerFolderBar,
  BannerGrid,
  BannerPreview,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  open,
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
  targetCount,
  applyError,
  handleChooseFolder,
  handleApply,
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
  isChanged,
  resetStep,
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="banner-dialog sm:max-w-4xl h-[92vh] flex flex-col gap-3 overflow-hidden">
      <DialogHeader>
        <DialogTitle>
          {{ targetCount > 1 ? `Banner for ${targetCount} textures` : `Banner${texture ? ` for ${texture.name}` : ''}` }}
        </DialogTitle>
        <DialogDescription class="text-xs">
          <template v-if="targetCount > 1">
            Each texture gets its own size. The preview shows {{ texture?.name }}.
          </template>
          <template v-else>Made at {{ texture?.width }}×{{ texture?.height }}.</template>
        </DialogDescription>
      </DialogHeader>

      <BannerTutorial v-if="showHint" @close="closeHint" />

      <div class="grid flex-1 min-h-0 gap-4 overflow-y-auto md:overflow-hidden md:grid-cols-[340px_minmax(0,1fr)]">
        <div class="space-y-2 min-w-0 md:min-h-0 md:overflow-y-auto md:pr-1">
          <BannerLooks />

          <BannerStep
            title="Background"
            :summary="backgroundSummary"
            :open="openStep === 'background'"
            :changed="isChanged('background')"
            @toggle="toggleStep('background')"
            @reset="resetStep('background')"
          >
            <p>The colour or pattern at the very back.</p>
            <BannerThemeControls />
          </BannerStep>

          <BannerStep
            title="Flag or image"
            :summary="flagSummary"
            :open="openStep === 'flag'"
            :changed="isChanged('flag')"
            @toggle="toggleStep('flag')"
            @reset="resetStep('flag')"
          >
            <p>A flag or picture laid over the background. Place it like any other layer.</p>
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
            <p>Pick the logo to place on the banner. The closest shapes come first.</p>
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
              @select="selected = $event"
            />
            <div class="border-t pt-2 space-y-2">
              <BannerLogoColourControls />
              <BannerLayerPlacement layer="logo" />
            </div>
          </BannerStep>

          <BannerStep
            title="Cloth"
            :summary="clothSummary"
            :open="openStep === 'cloth'"
            :changed="isChanged('cloth')"
            @toggle="toggleStep('cloth')"
            @reset="resetStep('cloth')"
          >
            <p>Shading over the layers that makes the banner look like cloth.</p>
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
        </div>
        <div class="min-w-0 md:min-h-0 md:overflow-y-auto" aria-label="Preview">
          <BannerPreview
            v-if="texture && selected"
            :texture="texture"
            :preview-url="previewUrl"
            :is-rendering="isRendering"
            :error="error ?? applyError"
            :turn="effectiveTurn"
          />
          <p v-else class="text-xs text-muted-foreground">Add a logo folder to see your banner here.</p>
        </div>

      </div>

      <BannerActions
        :can-apply="canApply"
        :apply-label="targetCount > 1 ? `Use on ${targetCount} textures` : undefined"
        :notice="savedNotice"
        @apply="handleApply"
        @save="handleSave"
        @library="openStep = 'logo'"
        @cancel="open = false"
      />
    </DialogContent>
  </Dialog>
</template>

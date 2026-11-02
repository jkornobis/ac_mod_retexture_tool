<script setup lang="ts">
import { open as openFolderDialog } from '@tauri-apps/plugin-dialog'
import { computed, ref, toRef, watch } from 'vue'
import BannerFitControls from '@/components/texture/BannerFitControls.vue'
import BannerFolderBar from '@/components/texture/BannerFolderBar.vue'
import BannerGrid from '@/components/texture/BannerGrid.vue'
import BannerPreview from '@/components/texture/BannerPreview.vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import { useBannerPreview } from '@/composables/useBannerPreview'
import type { MatchedTexture, Texture } from '@/types/index'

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
  banners,
  thumbnails,
  isLoading,
  loadError,
  restore,
  chooseFolder,
  rankedFor,
  matchesFor,
  discardPreviews,
} = useBannerLibrary()

// The first texture is the one previewed and used to rank the banners.
const texture = computed(() => props.textures[0])
const { selected, rendered, previewUrl, isRendering, error, clear } = useBannerPreview(
  texture,
  toRef(props, 'modPath'),
)

const applyError = ref<string | undefined>(undefined)
const isApplying = ref(false)

const open = computed({
  get: () => props.isOpen,
  set: (val) => emit('update:isOpen', val),
})

const ranked = computed(() => (texture.value ? rankedFor(texture.value).map((r) => r.banner) : []))
const canApply = computed(
  () => rendered.value !== undefined && !isRendering.value && !isApplying.value,
)
const targetCount = computed(() => props.textures.length)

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

watch(open, (val) => {
  if (val) {
    restore().catch((err) => console.error('Failed to restore banner library:', err))
    return
  }
  clear()
  discardPreviews()
})

defineExpose({
  BannerFitControls,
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
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-w-xl">
      <DialogHeader>
        <DialogTitle>
          {{ targetCount > 1 ? `Pick a banner for ${targetCount} textures` : `Pick a banner${texture ? ` for ${texture.name}` : ''}` }}
        </DialogTitle>
        <DialogDescription class="text-xs">
          <template v-if="targetCount > 1">
            Each texture gets its own size. Banners are ranked and previewed on {{ texture?.name }}.
          </template>
          <template v-else>
            The result is made at {{ texture?.width }}×{{ texture?.height }}. The closest shapes come first.
          </template>
        </DialogDescription>
      </DialogHeader>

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

      <BannerFitControls />

      <BannerPreview
        v-if="texture && selected"
        :texture="texture"
        :preview-url="previewUrl"
        :is-rendering="isRendering"
        :error="error ?? applyError"
        :can-apply="canApply"
        :apply-label="targetCount > 1 ? `Use for ${targetCount} textures` : undefined"
        @apply="handleApply"
      />
      <p v-else class="text-xs text-muted-foreground">Choose a banner to preview it on this texture.</p>
    </DialogContent>
  </Dialog>
</template>

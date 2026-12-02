<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CoverSponsorPanel from '@/components/texture/CoverSponsorPanel.vue'
import ReplaceWithBanner from '@/components/texture/ReplaceWithBanner.vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { MatchedTexture, Texture } from '@/types/index'

/** The one way to replace a texture: use a library banner, cover a sponsor, or make a new one. */
const props = defineProps<{
  isOpen: boolean
  /** The first is the one shown; with several, a library banner goes on all of them. */
  textures: Texture[]
  modPath: string
  startPath?: string
}>()

const emit = defineEmits<{
  'update:isOpen': [value: boolean]
  apply: [matched: MatchedTexture[]]
  /** Make a new banner in the Studio for this texture. */
  create: [texture: Texture]
}>()

type Tab = 'library' | 'cover' | 'create'

const tab = ref<Tab>('library')

const open = computed({
  get: () => props.isOpen,
  set: (value) => emit('update:isOpen', value),
})
const texture = computed(() => props.textures[0])
const coverBlocked = computed(() => {
  if (props.textures.length > 1) return 'Covering works on one texture at a time.'
  if (texture.value?.category === 'preview') return 'This is a preview picture, with no sponsor to cover.'
  return undefined
})

const TABS: { value: Tab; label: string }[] = [
  { value: 'library', label: 'Use a library banner' },
  { value: 'cover', label: 'Cover a sponsor only' },
  { value: 'create', label: 'Create a new banner' },
]

// Covers already drawn must survive a look at another tab, so the panel stays once it was opened.
const coverVisited = ref(false)
watch(tab, (value) => {
  if (value === 'cover') coverVisited.value = true
})
watch(open, (value) => {
  if (!value) return
  tab.value = 'library'
  coverVisited.value = false
})

const title = computed(() =>
  props.textures.length > 1
    ? `Replace ${props.textures.length} textures`
    : `Replace ${texture.value?.name ?? ''}`,
)
const description = computed(() =>
  props.textures.length > 1
    ? `Each texture gets its own size. The preview shows ${texture.value?.name}.`
    : `${texture.value?.width}×${texture.value?.height}. Nothing changes until you apply it.`,
)

function apply(matched: MatchedTexture[]) {
  emit('apply', matched)
  open.value = false
}

defineExpose({
  CoverSponsorPanel,
  ReplaceWithBanner,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  TABS,
  tab,
  open,
  texture,
  coverBlocked,
  coverVisited,
  title,
  description,
  apply,
  emit,
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="banner-dialog sm:max-w-[96vw] h-[92vh] flex flex-col gap-3 overflow-hidden">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription class="text-xs">{{ description }}</DialogDescription>
      </DialogHeader>

      <div class="flex gap-1 border-b pb-2" role="tablist" aria-label="How to replace it">
        <button
          v-for="item in TABS"
          :key="item.value"
          type="button"
          role="tab"
          class="replace-tab rounded-md border px-3 py-1.5 text-[13px] font-medium disabled:cursor-not-allowed disabled:!opacity-40"
          :class="tab === item.value ? 'border-primary bg-primary text-primary-foreground underline underline-offset-4' : ''"
          :aria-selected="tab === item.value"
          :disabled="item.value === 'cover' && !!coverBlocked"
          :title="item.value === 'cover' ? coverBlocked : undefined"
          @click="tab = item.value"
        >
          {{ item.label }}
        </button>
      </div>

      <template v-if="open && texture">
        <ReplaceWithBanner
          v-if="tab === 'library'"
          :key="texture.id"
          :textures="textures"
          :mod-path="modPath"
          :start-path="startPath"
          @apply="apply"
          @cancel="open = false"
        />
        <CoverSponsorPanel
          v-if="coverVisited"
          v-show="tab === 'cover'"
          :texture="texture"
          :mod-path="modPath"
          @apply="apply"
          @cancel="open = false"
        />
        <div v-if="tab === 'create'" class="mx-auto flex max-w-lg flex-1 flex-col items-center justify-center gap-3 text-center">
          <p class="text-sm font-semibold">Make it in the Banner Library</p>
          <p class="text-xs text-muted-foreground">
            Banner Studio opens at this texture's size, {{ texture.width }}×{{ texture.height }}. What you
            make is kept in your library, so you can use it again. Saving it brings you straight back
            here with it selected.
          </p>
          <Button class="replace-create" size="sm" @click="emit('create', texture)">Open Banner Studio</Button>
        </div>
      </template>
    </DialogContent>
  </Dialog>
</template>

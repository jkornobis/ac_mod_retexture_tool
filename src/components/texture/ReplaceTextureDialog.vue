<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BannerGuide from '@/components/texture/BannerGuide.vue'
import CoverSponsorPanel from '@/components/texture/CoverSponsorPanel.vue'
import ReplaceWithBanner from '@/components/texture/ReplaceWithBanner.vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import { hasRememberedCover } from '@/composables/useCoverSponsor'
import type { MatchedTexture, Texture } from '@/types/index'

/** The one way to replace a texture: say where the picture goes, then pick it and place it. */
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

type Tab = 'whole' | 'part' | 'box'

const tab = ref<Tab>('whole')
// A sheet found by the library goes to its parts, unless the user has already chosen.
const chosen = ref(false)
const { boards } = useBannerLibrary()
const hasSheet = computed(() => props.textures.length === 1 && boards.value.length > 1)
const partBlocked = computed(() => {
  if (props.textures.length > 1) return 'A part works on one texture at a time.'
  if (!hasSheet.value) return 'This texture does not hold several signs.'
  return undefined
})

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
  { value: 'whole', label: 'Whole texture' },
  { value: 'part', label: 'A part of it' },
  { value: 'box', label: 'My own box' },
]

const blockedReason = (value: Tab) =>
  value === 'box' ? coverBlocked.value : value === 'part' ? partBlocked.value : undefined

function choose(value: Tab) {
  chosen.value = true
  tab.value = value
}

watch(hasSheet, (found) => {
  if (found && !chosen.value && tab.value === 'whole') tab.value = 'part'
})

// Covers already drawn must survive a look at another tab, so the panel stays once it was opened.
const coverVisited = ref(false)
watch(tab, (value) => {
  if (value === 'box') coverVisited.value = true
})
watch(open, (value) => {
  if (!value) return
  // A texture covered before opens on its boxes, so a forgotten one can be added.
  const again = props.textures.length === 1 && hasRememberedCover(texture.value)
  tab.value = again ? 'box' : 'whole'
  chosen.value = again
  coverVisited.value = again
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
  BannerGuide,
  CoverSponsorPanel,
  ReplaceWithBanner,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  TABS,
  blockedReason,
  choose,
  hasSheet,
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
        <div class="flex items-start gap-2 pr-8">
          <div class="flex-1 space-y-1">
            <DialogTitle>{{ title }}</DialogTitle>
            <DialogDescription class="text-xs">{{ description }}</DialogDescription>
          </div>
          <BannerGuide section="replace" />
        </div>
      </DialogHeader>

      <div class="flex gap-1 border-b pb-2" role="tablist" aria-label="Where the picture goes">
        <button
          v-for="item in TABS"
          :key="item.value"
          type="button"
          role="tab"
          class="replace-tab rounded-md border px-3 py-1.5 text-[13px] font-medium disabled:cursor-not-allowed disabled:!opacity-40"
          :class="tab === item.value ? 'is-chosen' : ''"
          :aria-selected="tab === item.value"
          :disabled="!!blockedReason(item.value)"
          :title="blockedReason(item.value)"
          @click="choose(item.value)"
        >
          {{ item.label }}
        </button>
      </div>

      <template v-if="open && texture">
        <ReplaceWithBanner
          v-if="tab !== 'box'"
          :key="texture.id"
          :textures="textures"
          :mod-path="modPath"
          :start-path="startPath"
          :area="tab"
          @apply="apply"
          @cancel="open = false"
          @create="emit('create', texture)"
        />
        <CoverSponsorPanel
          v-if="coverVisited"
          v-show="tab === 'box'"
          :texture="texture"
          :mod-path="modPath"
          @apply="apply"
          @cancel="open = false"
        />
      </template>
    </DialogContent>
  </Dialog>
</template>

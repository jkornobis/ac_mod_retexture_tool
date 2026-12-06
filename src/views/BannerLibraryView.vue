<script setup lang="ts">
import { open as openFolderDialog } from '@tauri-apps/plugin-dialog'
import { ArrowLeftIcon, PlusIcon } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import BannerCard from '@/components/texture/BannerCard.vue'
import BannerGuide from '@/components/texture/BannerGuide.vue'
import BannerFolderBar from '@/components/texture/BannerFolderBar.vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAppView } from '@/composables/useAppView'
import { useBannerLibrary } from '@/composables/useBannerLibrary'
import { useLogoBackdrop } from '@/composables/useLogoBackdrop'
import StudioView from '@/views/StudioView.vue'

// The Banner Library is a page of its own; the Studio, where banners are made, sits inside it.
const { libraryPage, showLibrary, showStudio, showTextures, justSaved } = useAppView()
const {
  folder,
  banners,
  thumbnails,
  isLoading,
  loadError,
  wasRestored,
  restore,
  chooseFolder,
  openRecipe,
  hasRecipe,
  updateSettings,
} = useBannerLibrary()

const { backdropFor } = useLogoBackdrop()
const query = ref('')
type Sort = 'name' | 'newest' | 'size'
const sort = ref<Sort>('name')
const SORTS: { value: Sort; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'newest', label: 'Newest first' },
  { value: 'size', label: 'Largest first' },
]
const shown = computed(() => {
  const wanted = query.value.trim().toLowerCase()
  const found = wanted
    ? banners.value.filter((b) => b.name.toLowerCase().includes(wanted))
    : banners.value
  if (sort.value === 'name') return found
  const key = (b: (typeof found)[number]) =>
    sort.value === 'newest' ? (b.modified ?? 0) : b.width * b.height
  return [...found].sort((a, b) => key(b) - key(a))
})

// One banner opened in the detail sheet, and whether it can be opened again as a design.
const opened = ref<(typeof banners.value)[number] | undefined>(undefined)
const editable = ref(false)
const sheetOpen = computed({
  get: () => opened.value !== undefined,
  set: (value) => {
    if (!value) opened.value = undefined
  },
})
async function openBanner(banner: (typeof banners.value)[number]) {
  opened.value = banner
  editable.value = await hasRecipe(banner)
}
async function makeVariant() {
  const banner = opened.value
  if (!banner) return
  // Without a recipe the Studio opens with what it was last left with.
  await openRecipe(banner)
  opened.value = undefined
  showStudio()
}
// A new banner starts with its logo in proportion: a round logo must not come out as an oval.
async function startNewBanner() {
  try {
    await updateSettings({ fit: 'contain' })
  } catch (err) {
    console.error('Failed to save banner settings:', err)
  }
  showStudio()
}

function useOnTexture() {
  opened.value = undefined
  showTextures()
}

const slashed = (path: string) => path.split('\\').join('/')
const isNew = (path: string) =>
  justSaved.value !== undefined && slashed(path) === slashed(justSaved.value)

// Back from the Studio, the new banner must be in sight: no filter hides it, and the grid
// scrolls to it.
const grid = ref<HTMLElement | null>(null)
async function showNewBanner() {
  if (!justSaved.value || libraryPage.value !== 'grid') return
  query.value = ''
  await nextTick()
  const card = grid.value?.querySelector('.library-new-card')
  card?.scrollIntoView?.({ block: 'nearest' })
  // Focus lands on the new banner, for keyboard users and screen readers alike.
  card?.querySelector<HTMLElement>('button')?.focus?.()
}
watch([justSaved, libraryPage, () => banners.value.length], showNewBanner, { immediate: true })
onMounted(showNewBanner)

onMounted(() => {
  restore().catch((err) => console.error('Failed to restore banner library:', err))
})

async function handleChooseFolder() {
  const dir = await openFolderDialog({ directory: true, multiple: false })
  if (dir && !Array.isArray(dir)) await chooseFolder(dir)
}

defineExpose({
  BannerCard,
  BannerGuide,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  SORTS,
  sort,
  opened,
  editable,
  sheetOpen,
  openBanner,
  makeVariant,
  startNewBanner,
  useOnTexture,
  wasRestored,
  backdropFor,
  isNew,
  grid,
  justSaved,
  ArrowLeftIcon,
  PlusIcon,
  BannerFolderBar,
  Button,
  StudioView,
  libraryPage,
  showLibrary,
  showStudio,
  folder,
  banners,
  thumbnails,
  isLoading,
  loadError,
  query,
  shown,
  handleChooseFolder,
})
</script>

<template>
  <div v-if="libraryPage === 'studio'" class="flex h-full min-h-0 flex-col">
    <nav class="shrink-0 px-4 pt-2" aria-label="Back">
      <button
        type="button"
        class="library-back flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        @click="showLibrary()"
      >
        <ArrowLeftIcon :size="13" />
        Banner Library
      </button>
    </nav>
    <StudioView class="min-h-0 flex-1" />
  </div>

  <main v-else class="flex h-full min-h-0 flex-col gap-3 p-4" aria-label="Banner Library">
    <div class="flex flex-wrap items-center gap-3">
      <h2 class="text-lg font-semibold leading-none">Banner Library</h2>
      <p v-if="banners.length" class="text-xs text-muted-foreground" role="status">
        {{ shown.length === banners.length ? `${banners.length} banners` : `${shown.length} of ${banners.length} banners` }}
      </p>
      <span class="flex-1" />
      <BannerGuide section="library" />
      <select
        v-if="banners.length"
        v-model="sort"
        aria-label="Sort banners"
        class="library-sort rounded-md border bg-background px-2 py-1 text-xs"
      >
        <option v-for="item in SORTS" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
      <input
        v-if="banners.length"
        v-model="query"
        type="search"
        placeholder="Filter by name"
        aria-label="Filter banners by name"
        class="w-56 rounded-md border bg-background px-2 py-1 text-xs"
      />
      <Button size="sm" class="library-new" @click="startNewBanner()">
        <PlusIcon :size="14" />
        New banner
      </Button>
    </div>

    <BannerFolderBar
      :folder="folder"
      :banner-count="banners.length"
      :is-loading="isLoading"
      :load-error="loadError"
      @choose="handleChooseFolder"
    />

    <p v-if="wasRestored" class="library-restored text-xs text-muted-foreground" role="status">
      The library found its folder again after the app had forgotten it.
    </p>
    <p v-if="banners.length && !shown.length" class="text-xs text-muted-foreground">
      No banner has that name.
    </p>
    <ul
      v-if="shown.length"
      ref="grid"
      class="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto pr-1"
      style="grid-template-columns: repeat(auto-fill, minmax(220px, 1fr))"
    >
      <li
        v-for="banner in shown"
        :key="banner.id"
        class="library-card flex min-w-0 flex-col rounded-md border"
        :class="isNew(banner.path) ? 'library-new-card ring-2 ring-primary' : ''"
      >
        <button
          type="button"
          class="library-open rounded-md text-left hover:bg-muted/40"
          :aria-label="`Open ${banner.name}`"
          @click="openBanner(banner)"
        >
          <BannerCard :banner="banner" :thumbnail="thumbnails[banner.id]" tall>
            <p class="font-mono text-[10.5px] text-muted-foreground">{{ banner.width }}×{{ banner.height }}</p>
            <p v-if="isNew(banner.path)" class="text-[11px] font-semibold text-primary" role="status">Just saved</p>
          </BannerCard>
        </button>
      </li>
    </ul>

    <Dialog v-model:open="sheetOpen">
      <DialogContent class="library-sheet sm:max-w-2xl">
        <template v-if="opened">
          <DialogHeader>
            <DialogTitle>{{ opened.name }}</DialogTitle>
            <DialogDescription class="text-xs">
              {{ opened.width }}×{{ opened.height }}
            </DialogDescription>
          </DialogHeader>
          <div
            class="flex h-56 items-center justify-center overflow-hidden rounded-md border bg-checkerboard p-2"
            :class="backdropFor(thumbnails[opened.id])"
          >
            <img
              v-if="thumbnails[opened.id]"
              :src="thumbnails[opened.id]"
              :alt="opened.name"
              class="max-h-full max-w-full object-contain"
            />
          </div>
          <p class="library-sheet-note text-xs text-muted-foreground">
            {{
              editable
                ? 'A variant opens the Studio with this banner\'s design, and saves as a new banner. This one stays as it is.'
                : 'This banner has no saved design, so a variant opens the Studio with the settings you used last.'
            }}
          </p>
          <div class="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="outline" class="library-use" @click="useOnTexture()">
              Use on a texture
            </Button>
            <Button size="sm" class="library-variant" @click="makeVariant()">Make a variant</Button>
          </div>
        </template>
      </DialogContent>
    </Dialog>
  </main>
</template>

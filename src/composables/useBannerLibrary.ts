import { computed, ref } from 'vue'
import { stretchPercent } from '@/lib/bannerFit'
import {
  DEFAULT_BANNER_SETTINGS,
  loadBannerFolder,
  loadBannerSettings,
  saveBannerFolder,
  saveBannerSettings,
} from '@/lib/bannerLibraryStore'
import {
  clearBannerPreviews,
  keepBannerRender,
  previewReplacementImage,
  renderBanner,
  saveBannerToLibrary,
  scanBannerLibrary,
} from '@/lib/tauri'
import type {
  BannerEntry,
  BannerSettings,
  MatchedTexture,
  RenderedBanner,
  StockSource,
  Texture,
} from '@/types/index'

export interface RankedBanner {
  banner: BannerEntry
  stretch: number
}

const PERCENT = 100
/** Changes to the same settings within this time count as one step of undo, like a slider drag. */
const COALESCE_MS = 800
const MAX_HISTORY = 60

const folder = ref<string | undefined>(undefined)
const settings = ref<BannerSettings>({ ...DEFAULT_BANNER_SETTINGS })
const banners = ref<BannerEntry[]>([])
const thumbnails = ref<Record<string, string>>({})
const isLoading = ref(false)
const loadError = ref<string | undefined>(undefined)
const undoStack = ref<BannerSettings[]>([])
const redoStack = ref<BannerSettings[]>([])
let lastChange = { keys: '', at: 0 }

export function resetBannerHistory() {
  undoStack.value = []
  redoStack.value = []
  lastChange = { keys: '', at: 0 }
}

async function loadThumbnails(entries: BannerEntry[]) {
  await Promise.all(
    entries.map(async (entry) => {
      try {
        const preview = await previewReplacementImage(entry.path)
        thumbnails.value = { ...thumbnails.value, [entry.id]: preview }
      } catch (err) {
        console.warn(`Failed to preview banner ${entry.path}:`, err)
      }
    }),
  )
}

async function refresh() {
  if (!folder.value) return
  isLoading.value = true
  loadError.value = undefined
  thumbnails.value = {}
  try {
    banners.value = await scanBannerLibrary(folder.value)
    await loadThumbnails(banners.value)
  } catch (err) {
    banners.value = []
    loadError.value = String(err)
  } finally {
    isLoading.value = false
  }
}

/** Preview images are not real textures, so there is no original transparency to keep. */
function stockSourceFor(texture: Texture, modPath: string): StockSource | undefined {
  if (texture.category === 'preview') return undefined
  if (texture.source === 'kn5') {
    return { source: 'kn5', kn5Path: texture.path, textureName: texture.name }
  }
  return { source: 'skin', modPath, filePath: texture.path }
}

export function useBannerLibrary() {
  async function restore() {
    settings.value = await loadBannerSettings()
    if (folder.value) return
    folder.value = await loadBannerFolder()
    await refresh()
  }

  async function chooseFolder(path: string) {
    folder.value = path
    await saveBannerFolder(path)
    await refresh()
  }

  async function updateSettings(change: Partial<BannerSettings>) {
    const keys = Object.keys(change).sort().join(',')
    const now = Date.now()
    const sameDrag = keys === lastChange.keys && now - lastChange.at < COALESCE_MS
    if (!sameDrag) {
      undoStack.value = [...undoStack.value, settings.value].slice(-MAX_HISTORY)
      redoStack.value = []
    }
    lastChange = { keys, at: now }
    settings.value = { ...settings.value, ...change }
    await saveBannerSettings(settings.value)
  }

  async function undo() {
    const previous = undoStack.value[undoStack.value.length - 1]
    if (!previous) return
    undoStack.value = undoStack.value.slice(0, -1)
    redoStack.value = [...redoStack.value, settings.value]
    lastChange = { keys: '', at: 0 }
    settings.value = previous
    await saveBannerSettings(settings.value)
  }

  async function redo() {
    const next = redoStack.value[redoStack.value.length - 1]
    if (!next) return
    redoStack.value = redoStack.value.slice(0, -1)
    undoStack.value = [...undoStack.value, settings.value]
    lastChange = { keys: '', at: 0 }
    settings.value = next
    await saveBannerSettings(settings.value)
  }

  const canUndo = computed(() => undoStack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)

  function rankedFor(texture: Texture): RankedBanner[] {
    return banners.value
      .map((banner) => ({ banner, stretch: stretchPercent(banner, texture) }))
      .sort((a, b) => a.stretch - b.stretch)
  }

  /** Renders the banner at the texture's exact size so it needs no dimension warning at repack. */
  function render(texture: Texture, banner: BannerEntry, modPath: string): Promise<RenderedBanner> {
    return renderBanner({
      bannerPath: banner.path,
      width: texture.width,
      height: texture.height,
      backdrop: settings.value.backdrop,
      fit: settings.value.fit,
      logoColor: settings.value.logoColor,
      logoTurn: settings.value.logoTurn ?? 'auto',
      turn: settings.value.turn,
      clothWindy: settings.value.clothOn ? settings.value.clothWindy / PERCENT : undefined,
      clothStyle: settings.value.clothStyle,
      clothZoom: settings.value.clothZoom / PERCENT,
      clothStretch: settings.value.clothStretch / PERCENT,
      lines: settings.value.lines,
      linesCount: settings.value.linesCount,
      linesShift: settings.value.linesShift / PERCENT,
      foldsOverLogo: settings.value.foldsOverLogo,
      pattern: settings.value.theme === 'pattern' ? settings.value.pattern : 'none',
      patternColor: settings.value.patternColor,
      patternCells: settings.value.patternCells,
      backgroundPath: settings.value.backgroundPath ?? undefined,
      backgroundFit: settings.value.flagFit,
      backgroundPlacement: {
        alignX: settings.value.flagAlignX,
        alignY: settings.value.flagAlignY,
        scale: settings.value.flagScalePercent / PERCENT,
      },
      placement: {
        alignX: settings.value.alignX,
        alignY: settings.value.alignY,
        scale: settings.value.scalePercent / PERCENT,
      },
      textureName: texture.name,
      stock: settings.value.keepStockTransparency ? stockSourceFor(texture, modPath) : undefined,
    })
  }

  async function matchFor(texture: Texture, rendered: RenderedBanner): Promise<MatchedTexture> {
    return {
      texture,
      sourcePath: rendered.path,
      previewUrl: await previewReplacementImage(rendered.path),
      sourceWidth: rendered.width,
      sourceHeight: rendered.height,
      hasDimensionMismatch: false,
    }
  }

  /**
   * Renders the banner for every target (reusing a render already made for one of them) and
   * moves each result out of the scratch folder, because queued replacements point at it.
   */
  async function matchesFor(
    textures: Texture[],
    banner: BannerEntry,
    modPath: string,
    ready?: { textureId: string; rendered: RenderedBanner },
  ): Promise<MatchedTexture[]> {
    const matches: MatchedTexture[] = []
    for (const texture of textures) {
      const rendered =
        ready?.textureId === texture.id ? ready.rendered : await render(texture, banner, modPath)
      const kept = await keepBannerRender(rendered.path)
      matches.push(await matchFor(texture, { ...rendered, path: kept }))
    }
    return matches
  }

  /** Keeps a finished render in the library so it is offered as a banner from now on. */
  async function saveToLibrary(rendered: RenderedBanner): Promise<string> {
    const saved = await saveBannerToLibrary(rendered.path, folder.value)
    if (!folder.value) {
      folder.value = saved.folder
      await saveBannerFolder(saved.folder)
    }
    await refresh()
    return saved.path
  }

  function discardPreviews() {
    clearBannerPreviews().catch((err) => console.warn('Failed to clear banner previews:', err))
  }

  return {
    folder,
    settings,
    banners,
    thumbnails,
    isLoading,
    loadError,
    restore,
    chooseFolder,
    updateSettings,
    undo,
    redo,
    canUndo,
    canRedo,
    rankedFor,
    render,
    matchFor,
    matchesFor,
    saveToLibrary,
    discardPreviews,
  }
}

/** Test helper: the module keeps shared state like the other composables. */
export function resetBannerLibrary() {
  folder.value = undefined
  settings.value = { ...DEFAULT_BANNER_SETTINGS }
  banners.value = []
  thumbnails.value = {}
  isLoading.value = false
  loadError.value = undefined
  resetBannerHistory()
}

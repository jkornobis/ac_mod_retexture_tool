import { computed, ref } from 'vue'
import { stretchPercent } from '@/lib/bannerFit'
import { STEP_KEYS, type StepName } from '@/lib/bannerLooks'
import { byReadingOrder, type CutAxis, sameRegion, splitBoard } from '@/lib/bannerParts'
import {
  DEFAULT_BANNER_SETTINGS,
  loadBannerFolder,
  bumpUsage,
  loadBannerSettings,
  loadTextureCuts,
  saveBannerFolder,
  saveBannerSettings,
  saveTextureCuts,
} from '@/lib/bannerLibraryStore'
import {
  clearBannerPreviews,
  defaultBannerFolder,
  detectTextureBoards,
  keepBannerRender,
  loadBannerRecipe,
  previewReplacementImage,
  renderBanner,
  saveBannerRecipe,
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
  TextureRegion,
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
/** Set when the library found its folder again after the app had forgotten it. */
const wasRestored = ref(false)
const loadError = ref<string | undefined>(undefined)
const undoStack = ref<BannerSettings[]>([])
const redoStack = ref<BannerSettings[]>([])
let lastChange = { keys: '', at: 0 }
/** The boards packed into the texture being dressed, and the one chosen; none means the whole texture. */
const boards = ref<TextureRegion[]>([])
let detectedBoards: TextureRegion[] = []
let cutsKey: string | undefined
/** What the boards kept so far add up to: the next board is dressed on top of it. */
const staged = ref<{ path: string; parts: TextureRegion[] } | undefined>(undefined)
const part = ref<TextureRegion | undefined>(undefined)
/** The id of the texture found to be a cut-out logo, if the one being dressed is one. */
const cutoutId = ref<string | undefined>(undefined)
/** On a cut-out, keeps the old shape instead of letting the new banner bring its own. */
const keepShape = ref(false)
/** How many textures of the same size are looked at to find a shared layout. */
const MAX_SIBLINGS = 24

export function resetBoards() {
  boards.value = []
  detectedBoards = []
  cutsKey = undefined
  staged.value = undefined
  part.value = undefined
  cutoutId.value = undefined
  keepShape.value = false
}

export function resetBannerHistory() {
  undoStack.value = []
  redoStack.value = []
  lastChange = { keys: '', at: 0 }
}

/** A few at a time, so a library of hundreds shows its first cards at once and stays responsive. */
const THUMBNAIL_BATCH = 8

async function loadThumbnails(entries: BannerEntry[]) {
  for (let i = 0; i < entries.length; i += THUMBNAIL_BATCH) {
    await Promise.all(
      entries.slice(i, i + THUMBNAIL_BATCH).map(async (entry) => {
        try {
          const preview = await previewReplacementImage(entry.path)
          thumbnails.value = { ...thumbnails.value, [entry.id]: preview }
        } catch (err) {
          console.warn(`Failed to preview banner ${entry.path}:`, err)
        }
      }),
    )
  }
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

/** Preview images are not real textures, so there is no original to keep anything of. */
export function stockSourceFor(texture: Texture, modPath: string): StockSource | undefined {
  if (texture.category === 'preview') return undefined
  if (texture.source === 'kn5') {
    return { source: 'kn5', kn5Path: texture.path, textureName: texture.name }
  }
  return { source: 'skin', modPath, filePath: texture.path }
}

async function recalledCuts(key: string): Promise<TextureRegion[] | undefined> {
  try {
    return await loadTextureCuts(key)
  } catch {
    return undefined
  }
}

/** Notes which steps an edit touched. Counting must never get in the way of editing. */
function countUsage(keys: string[]) {
  try {
    const steps = (Object.keys(STEP_KEYS) as StepName[]).filter((step) =>
      STEP_KEYS[step].some((key) => keys.includes(key)),
    )
    bumpUsage(steps).catch(() => undefined)
  } catch {
    // no counting without a store, for example in a test
  }
}

async function defaultFolderOrNothing(): Promise<string | null> {
  try {
    return (await defaultBannerFolder()) ?? null
  } catch {
    return null
  }
}

async function recipeOrNothing(banner: BannerEntry): Promise<string | null> {
  try {
    return (await loadBannerRecipe(banner.path)) ?? null
  } catch {
    return null
  }
}

export function useBannerLibrary() {
  async function restore() {
    settings.value = await loadBannerSettings()
    if (folder.value) return
    folder.value = await loadBannerFolder()
    if (!folder.value) {
      // The app forgot its folder (the store went missing): the default one may still hold banners.
      const found = await defaultFolderOrNothing()
      if (found) {
        folder.value = found
        wasRestored.value = true
        try {
          await saveBannerFolder(found)
        } catch {
          // the folder is found again next time
        }
      }
    }
    await refresh()
  }

  /**
   * Puts the design a banner was made from back into the Studio. False when the banner has no
   * recipe (it was saved before recipes existed, or comes from elsewhere).
   */
  async function openRecipe(banner: BannerEntry): Promise<boolean> {
    const text = await recipeOrNothing(banner)
    if (!text) return false
    try {
      const recipe = JSON.parse(text) as Partial<BannerSettings>
      await updateSettings({ ...DEFAULT_BANNER_SETTINGS, ...recipe, advanced: settings.value.advanced })
      return true
    } catch {
      return false
    }
  }

  async function hasRecipe(banner: BannerEntry): Promise<boolean> {
    return !!(await recipeOrNothing(banner))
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
    if (!sameDrag) countUsage(Object.keys(change))
    settings.value = { ...settings.value, ...change }
    await saveBannerSettings(settings.value)
  }

  /** Switching between Quick and Advanced is not an edit of the banner, so it is not undone. */
  async function setAdvanced(on: boolean) {
    settings.value = { ...settings.value, advanced: on }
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

  /**
   * Finds the boards packed into the texture; a texture with none comes back as one board.
   * `others` are the mod's other textures: those of the same size may share its layout.
   */
  async function findBoards(texture: Texture, modPath: string, others: Texture[] = []) {
    resetBoards()
    const stock = stockSourceFor(texture, modPath)
    if (!stock) return
    try {
      const siblings = others
        .filter((o) => o.id !== texture.id && o.width === texture.width && o.height === texture.height)
        .map((o) => stockSourceFor(o, modPath))
        .filter((s) => s !== undefined)
        .slice(0, MAX_SIBLINGS)
      const found = await detectTextureBoards(stock, siblings)
      cutoutId.value = found.some((b) => b.cutout) ? texture.id : undefined
      detectedBoards = [...found].sort(byReadingOrder)
      boards.value = detectedBoards
      cutsKey = `${texture.path}|${texture.name}`
      const mine = await recalledCuts(cutsKey)
      // Cuts the user made before are used again, if they still fit this texture.
      if (mine?.length && mine.every((r) => r.x + r.width <= texture.width && r.y + r.height <= texture.height)) {
        boards.value = [...mine].sort(byReadingOrder)
      }
    } catch (err) {
      console.warn(`Failed to look for boards in ${texture.name}:`, err)
    }
  }

  /** Cuts a board in two where the user clicked; the chosen board is let go when it is the one cut. */
  function cutBoard(board: TextureRegion, axis: CutAxis, at: number): boolean {
    const halves = splitBoard(board, axis, at)
    if (!halves) return false
    boards.value = boards.value
      .flatMap((b) => (sameRegion(b, board) ? halves : [b]))
      .sort(byReadingOrder)
    rememberCuts(boards.value)
    if (sameRegion(part.value, board)) part.value = undefined
    if (staged.value) {
      staged.value = {
        ...staged.value,
        parts: staged.value.parts.filter((p) => !sameRegion(p, board)),
      }
    }
    return true
  }

  function rememberCuts(list: TextureRegion[] | undefined) {
    if (!cutsKey) return
    try {
      saveTextureCuts(cutsKey, list).catch((err) => console.warn('Failed to remember the cuts:', err))
    } catch {
      // remembering is a convenience; editing goes on without it
    }
  }

  /** Goes back to the boards the tool found on its own. */
  function restoreBoards() {
    rememberCuts(undefined)
    boards.value = [...detectedBoards]
    part.value = undefined
    staged.value = undefined
  }

  /** Keeps the board just dressed, so the next board is added to it and not to the stock. */
  async function keepPart(rendered: RenderedBanner) {
    const board = part.value
    if (!board) return
    const path = await keepBannerRender(rendered.path)
    const before = staged.value?.parts ?? []
    staged.value = {
      path,
      parts: [...before.filter((p) => !sameRegion(p, board)), board],
    }
  }

  /**
   * Renders the banner at the texture's exact size so it needs no dimension warning at repack.
   * `look` replaces the Studio's current options, for using a library banner as it is.
   */
  function render(
    texture: Texture,
    banner: BannerEntry,
    modPath: string,
    look?: BannerSettings,
  ): Promise<RenderedBanner> {
    const options = look ?? settings.value
    return renderBanner({
      bannerPath: banner.path,
      width: texture.width,
      height: texture.height,
      backdrop: options.backdrop,
      fit: options.fit,
      logoColor: options.logoColor,
      logoTurn: options.logoTurn ?? 'auto',
      turn: options.turn,
      clothWindy: options.clothOn ? options.clothWindy / PERCENT : undefined,
      clothStyle: options.clothStyle,
      clothZoom: options.clothZoom / PERCENT,
      clothStretch: options.clothStretch / PERCENT,
      lines: options.lines,
      linesCount: options.linesCount,
      linesShift: options.linesShift / PERCENT,
      foldsOverLogo: options.foldsOverLogo,
      pattern: options.theme === 'pattern' ? options.pattern : 'none',
      patternColor: options.patternColor,
      patternCells: options.patternCells,
      backgroundPath: options.backgroundPath ?? undefined,
      backgroundFit: options.flagFit,
      backgroundPlacement: {
        alignX: options.flagAlignX,
        alignY: options.flagAlignY,
        scale: options.flagScalePercent / PERCENT,
      },
      placement: {
        alignX: options.alignX,
        alignY: options.alignY,
        scale: options.scalePercent / PERCENT,
      },
      textureName: texture.name,
      // The original is always sent: its dirt is kept whatever else is chosen.
      stock: stockSourceFor(texture, modPath),
      keepAlpha: options.keepStockTransparency || part.value !== undefined,
      ownShape: cutoutId.value === texture.id && !keepShape.value,
      region: part.value,
      // Boards are added one after another: the next one starts from what the last one made.
      basePath: part.value ? (staged.value?.path ?? texture.replacement?.sourcePath) : undefined,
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
    look?: BannerSettings,
  ): Promise<MatchedTexture[]> {
    const matches: MatchedTexture[] = []
    for (const texture of textures) {
      const rendered =
        ready?.textureId === texture.id ? ready.rendered : await render(texture, banner, modPath, look)
      const kept = await keepBannerRender(rendered.path)
      matches.push(await matchFor(texture, { ...rendered, path: kept }))
    }
    return matches
  }

  /** Keeps a finished render in the library so it is offered as a banner from now on. */
  async function saveToLibrary(rendered: RenderedBanner): Promise<string> {
    const saved = await saveBannerToLibrary(rendered.path, folder.value)
    // The recipe is a convenience: failing to keep it must not lose the banner.
    try {
      await saveBannerRecipe(saved.path, JSON.stringify(settings.value))
    } catch (err) {
      console.warn('Failed to keep the banner recipe:', err)
    }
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
    boards,
    part,
    cutoutId,
    keepShape,
    findBoards,
    cutBoard,
    restoreBoards,
    keepPart,
    staged,
    banners,
    thumbnails,
    isLoading,
    loadError,
    restore,
    wasRestored,
    openRecipe,
    hasRecipe,
    chooseFolder,
    updateSettings,
    setAdvanced,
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
  wasRestored.value = false
  loadError.value = undefined
  resetBannerHistory()
  resetBoards()
}

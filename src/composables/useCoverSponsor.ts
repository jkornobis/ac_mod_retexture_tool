import { computed, type Ref, ref, watch } from 'vue'
import { freeSpace, moved } from '@/lib/bannerPan'
import { SHARP_PREVIEW } from '@/lib/previewSize'
import { coverSponsor, findSign, keepBannerRender, previewReplacementImage } from '@/lib/tauri'
import type { CoveredTexture, CoverPatch, MatchedTexture, Texture, TextureRegion } from '@/types/index'
import { stockSourceFor, useBannerLibrary } from './useBannerLibrary'

/** A box smaller than this, in texture pixels, is a slip of the hand. */
const MIN_BOX = 8
const START_SCALE = 0.9

type Point = { x: number; y: number }
/** Which part of the chosen box is held: the box itself, or one side or corner. */
export type BoxGrip = 'move' | 'inside' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

/**
 * The boxes behind each cover that was used, kept while the app is open so a texture can be
 * reopened and its boxes changed. It only applies while the queued picture is still that cover.
 */
const COVERS_KEY = 'cover-boxes'
type UsedCover = { patches: CoverPatch[]; keptPath: string }

/** Kept in the window's own storage too, so the boxes are still there after the app is reopened. */
function loadCovers(): Map<string, UsedCover> {
  try {
    const raw = localStorage.getItem(COVERS_KEY)
    return new Map(raw ? (Object.entries(JSON.parse(raw)) as [string, UsedCover][]) : [])
  } catch {
    return new Map()
  }
}

function saveCovers(covers: Map<string, UsedCover>) {
  try {
    localStorage.setItem(COVERS_KEY, JSON.stringify(Object.fromEntries(covers)))
  } catch {
    // storage is unavailable: the boxes are only kept until the app closes
  }
}

const usedCovers = loadCovers()

function rememberedCover(tex: Texture | undefined) {
  const kept = tex && usedCovers.get(tex.id)
  return kept && tex.replacement?.sourcePath === kept.keptPath ? kept : undefined
}

/** Whether this texture's queued picture came from covers whose boxes can be opened again. */
export function hasRememberedCover(tex: Texture | undefined): boolean {
  return rememberedCover(tex) !== undefined
}
type PickerWindow = { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }

/**
 * The covers being laid over one texture. All of them are drawn together by the app after every
 * change; one drawing runs at a time and the newest covers win.
 */
export function useCoverSponsor(texture: Ref<Texture | undefined>, modPath: Ref<string>) {
  const { banners } = useBannerLibrary()

  const patches = ref<CoverPatch[]>([])
  const selected = ref(0)
  const result = ref<CoveredTexture | undefined>(undefined)
  const previewUrl = ref<string | undefined>(undefined)
  const isRendering = ref(false)
  const isApplying = ref(false)
  const error = ref<string | undefined>(undefined)
  /** Draws on the original even when a banner is already queued for this texture. */
  const fromOriginal = ref(false)
  const drag = ref<Point | undefined>(undefined)
  const ghost = ref<TextureRegion | undefined>(undefined)
  const logoQuery = ref('')
  /** Whether what is on screen matches the covers as they are now. */
  const upToDate = ref(false)
  const isFinding = ref(false)
  /** Said when a click found nothing to box. */
  const notice = ref<string | undefined>(undefined)
  /** A box being moved or resized, with the box as it was when it was picked up. */
  let holding:
    | {
        grip: BoxGrip
        from: Point
        origin: TextureRegion
        index: number
        before: Snapshot
        changed: boolean
        /** For moving the picture inside the box: where it sat and how far it can go. */
        align: Point
        free: Point
      }
    | undefined
  /** What dragging the chosen box moves: the box itself, or the picture inside it. */
  const moves = ref<'box' | 'banner'>('box')
  let version = 0
  let session = 0
  let isRunning = false

  const current = computed(() => patches.value[selected.value])
  const currentColour = computed(
    () => current.value?.color ?? result.value?.colors[selected.value] ?? '#808080',
  )
  const canApply = computed(() => patches.value.length > 0 && upToDate.value && !isRendering.value)
  const logos = computed(() => {
    const query = logoQuery.value.trim().toLowerCase()
    return query ? banners.value.filter((b) => b.name.toLowerCase().includes(query)) : banners.value
  })
  const canPick = typeof window !== 'undefined' && !!(window as PickerWindow).EyeDropper

  /** The room the chosen cover's picture has inside its box; none when it fills it exactly. */
  function roomOf(patch: CoverPatch | undefined): Point {
    const logo = patch?.logoPath ? banners.value.find((b) => b.path === patch.logoPath) : undefined
    if (!patch || !logo) return { x: 0, y: 0 }
    // A whole banner fills the box its own way; a logo always sits whole inside it, at its size.
    return patch.whole
      ? freeSpace(logo, patch.region, patch.fit ?? 'stretch')
      : freeSpace(logo, patch.region, 'contain', patch.scale)
  }
  const canMoveInside = computed(() => {
    const room = roomOf(current.value)
    return Math.abs(room.x) >= 1 || Math.abs(room.y) >= 1
  })

  const onCutout = computed(() => result.value?.cutouts?.[selected.value] === true)

  function discard() {
    session += 1
    isFinding.value = false
    notice.value = undefined
    version += 1
    patches.value = []
    selected.value = 0
    result.value = undefined
    previewUrl.value = undefined
    error.value = undefined
    upToDate.value = false
    drag.value = undefined
    ghost.value = undefined
    holding = undefined
    past.value = []
    future.value = []
    lastChange = ''
  }

  function start() {
    discard()
    fromOriginal.value = false
    logoQuery.value = ''
    const kept = rememberedCover(texture.value)
    if (!kept) return
    // The boxes come back and are drawn on the original again, so none is drawn twice.
    patches.value = kept.patches
    selected.value = Math.max(0, kept.patches.length - 1)
    fromOriginal.value = true
    redraw()
  }

  async function drawOnce(tex: Texture) {
    const mine = version
    const stock = stockSourceFor(tex, modPath.value)
    if (!stock || patches.value.length === 0) {
      result.value = undefined
      previewUrl.value = undefined
      return
    }
    error.value = undefined
    try {
      const drawn = await coverSponsor({
        patches: patches.value,
        stock,
        basePath: fromOriginal.value ? undefined : tex.replacement?.sourcePath,
        textureName: tex.name,
      })
      const url = await previewReplacementImage(drawn.path, SHARP_PREVIEW)
      if (mine !== version) return
      result.value = drawn
      previewUrl.value = url
      upToDate.value = true
    } catch (err) {
      if (mine !== version) return
      error.value = String(err)
    }
  }

  async function redraw() {
    version += 1
    upToDate.value = false
    if (isRunning) return
    isRunning = true
    isRendering.value = true
    try {
      let drawnFor = -1
      while (drawnFor !== version && texture.value) {
        drawnFor = version
        await drawOnce(texture.value)
      }
    } finally {
      isRunning = false
      isRendering.value = false
    }
  }

  watch(fromOriginal, redraw)

  /** Where the pointer is, in texture pixels. */
  function pointOf(event: PointerEvent, within?: HTMLElement): Point | undefined {
    const tex = texture.value
    const box = (within ?? (event.currentTarget as HTMLElement)).getBoundingClientRect()
    if (!tex || box.width === 0 || box.height === 0) return undefined
    const clamp = (share: number) => Math.min(1, Math.max(0, share))
    return {
      x: Math.round(clamp((event.clientX - box.left) / box.width) * tex.width),
      y: Math.round(clamp((event.clientY - box.top) / box.height) * tex.height),
    }
  }

  function boxBetween(a: Point, b: Point): TextureRegion {
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(a.x - b.x),
      height: Math.abs(a.y - b.y),
    }
  }

  function startDrag(event: PointerEvent) {
    event.preventDefault()
    drag.value = pointOf(event)
    const stage = event.currentTarget as HTMLElement
    stage.setPointerCapture?.(event.pointerId)
  }

  /** Picks up the chosen box by its body (move) or by a side or corner (resize). */
  function startHold(event: PointerEvent, grip: BoxGrip) {
    event.preventDefault()
    const from = pointOf(event, stageOf(event))
    const region = current.value?.region
    if (!from || !region) return
    holding = {
      grip,
      from,
      origin: { ...region },
      index: selected.value,
      before: snapshot(),
      changed: false,
      align: { x: current.value?.alignX ?? 0.5, y: current.value?.alignY ?? 0.5 },
      free: roomOf(current.value),
    }
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  }

  const stageOf = (event: PointerEvent) =>
    (event.currentTarget as HTMLElement).closest('.cover-stage') as HTMLElement

  function reshaped(grip: BoxGrip, origin: TextureRegion, dx: number, dy: number): TextureRegion {
    const tex = texture.value
    const maxX = tex?.width ?? origin.x + origin.width
    const maxY = tex?.height ?? origin.y + origin.height
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
    if (grip === 'move') {
      return {
        ...origin,
        x: clamp(origin.x + dx, 0, maxX - origin.width),
        y: clamp(origin.y + dy, 0, maxY - origin.height),
      }
    }
    let left = origin.x
    let top = origin.y
    let right = origin.x + origin.width
    let bottom = origin.y + origin.height
    if (grip.includes('w')) left = clamp(left + dx, 0, right - MIN_BOX)
    if (grip.includes('e')) right = clamp(right + dx, left + MIN_BOX, maxX)
    if (grip.includes('n')) top = clamp(top + dy, 0, bottom - MIN_BOX)
    if (grip.includes('s')) bottom = clamp(bottom + dy, top + MIN_BOX, maxY)
    return { x: left, y: top, width: right - left, height: bottom - top }
  }

  function moveHeld(event: PointerEvent) {
    const held = holding
    const here = held && pointOf(event)
    if (!held || !here) return
    const dx = here.x - held.from.x
    const dy = here.y - held.from.y
    const inside = held.grip === 'inside'
    const update: Partial<CoverPatch> = inside
      ? {
          alignX: moved(held.align.x, held.free.x, dx),
          alignY: moved(held.align.y, held.free.y, dy),
        }
      : { region: reshaped(held.grip, held.origin, dx, dy) }
    if (!held.changed) {
      const same = inside
        ? update.alignX === held.align.x && update.alignY === held.align.y
        : JSON.stringify(update.region) === JSON.stringify(held.origin)
      if (same) return
      held.changed = true
      past.value = [...past.value, held.before]
      future.value = []
      lastChange = ''
    }
    patches.value = patches.value.map((p, i) => (i === held.index ? { ...p, ...update } : p))
    // The picture follows the pointer; a box is drawn once it is let go.
    if (inside) redraw()
  }

  function moveDrag(event: PointerEvent) {
    if (holding) {
      moveHeld(event)
      return
    }
    const here = drag.value && pointOf(event)
    if (drag.value && here) ghost.value = boxBetween(drag.value, here)
  }

  function endDrag(event: PointerEvent) {
    if (holding) {
      const changed = holding.changed
      holding = undefined
      if (changed) redraw()
      return
    }
    const from = drag.value
    const to = pointOf(event)
    drag.value = undefined
    ghost.value = undefined
    if (!from || !to) return
    const region = boxBetween(from, to)
    if (region.width < MIN_BOX && region.height < MIN_BOX) {
      clickAt(to).catch((err) => {
        error.value = String(err)
      })
      return
    }
    if (region.width < MIN_BOX || region.height < MIN_BOX) return
    addCover(region)
  }

  const holds = (r: TextureRegion, p: Point) =>
    p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height

  /** A click picks the cover under it, or else boxes the sign found there. */
  async function clickAt(point: Point) {
    const under = patches.value.map((p) => holds(p.region, point)).lastIndexOf(true)
    if (under >= 0) {
      selected.value = under
      return
    }
    const tex = texture.value
    const stock = tex && stockSourceFor(tex, modPath.value)
    if (!tex || !stock || isFinding.value) return
    const mine = session
    notice.value = undefined
    isFinding.value = true
    try {
      const inside = {
        x: Math.min(point.x, tex.width - 1),
        y: Math.min(point.y, tex.height - 1),
      }
      const region = await findSign(inside, stock)
      if (mine !== session) return
      if (region) addCover(region)
      else notice.value = 'No sign found there. Click a plain part of it, or drag a box.'
    } finally {
      if (mine === session) isFinding.value = false
    }
  }

  /** What undo and redo go back to: the boxes and which one was being changed. */
  type Snapshot = { patches: CoverPatch[]; selected: number }
  const past = ref<Snapshot[]>([])
  const future = ref<Snapshot[]>([])
  let lastChange = ''
  const canUndo = computed(() => past.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)
  const snapshot = (): Snapshot => ({ patches: patches.value, selected: selected.value })

  /** Remembers the boxes as they are, before a change. Dragging a colour counts as one step. */
  function remember(key = '') {
    if (key && key === lastChange) return
    lastChange = key
    past.value = [...past.value, snapshot()]
    future.value = []
  }

  function restoreFrom(shot: Snapshot) {
    patches.value = shot.patches
    selected.value = Math.min(shot.selected, Math.max(0, shot.patches.length - 1))
    notice.value = undefined
    lastChange = ''
    redraw()
  }

  function undo() {
    const shot = past.value[past.value.length - 1]
    if (!shot) return
    future.value = [...future.value, snapshot()]
    past.value = past.value.slice(0, -1)
    restoreFrom(shot)
  }

  function redo() {
    const shot = future.value[future.value.length - 1]
    if (!shot) return
    past.value = [...past.value, snapshot()]
    future.value = future.value.slice(0, -1)
    restoreFrom(shot)
  }

  function addCover(region: TextureRegion) {
    notice.value = undefined
    remember()
    // The next cover starts with the same logo and size: one sponsor often replaces several.
    const last = current.value
    patches.value = [
      ...patches.value,
      {
        region,
        logoPath: last?.logoPath,
        scale: last?.scale ?? START_SCALE,
        whole: last?.whole,
        logoColor: last?.logoColor,
        fit: last?.fit,
      },
    ]
    selected.value = patches.value.length - 1
    redraw()
  }

  function change(update: Partial<CoverPatch>) {
    remember(`${selected.value}:${Object.keys(update).join(',')}`)
    patches.value = patches.value.map((p, i) => (i === selected.value ? { ...p, ...update } : p))
    redraw()
  }

  /** Moves the chosen box, or the picture inside it, a step with the arrow keys. */
  function nudge(dx: number, dy: number) {
    const patch = current.value
    if (!patch) return
    const index = selected.value
    const inside = moves.value === 'banner' && canMoveInside.value
    remember(`${index}:nudge${inside ? '-inside' : ''}`)
    const room = roomOf(patch)
    const update: Partial<CoverPatch> = inside
      ? {
          alignX: moved(patch.alignX ?? 0.5, room.x, dx),
          alignY: moved(patch.alignY ?? 0.5, room.y, dy),
        }
      : { region: reshaped('move', patch.region, dx, dy) }
    patches.value = patches.value.map((p, i) => (i === index ? { ...p, ...update } : p))
    redraw()
  }

  function centre() {
    change({ alignX: 0.5, alignY: 0.5 })
  }

  function remove() {
    remember()
    patches.value = patches.value.filter((_, i) => i !== selected.value)
    selected.value = Math.max(0, patches.value.length - 1)
    redraw()
  }

  async function pickFromScreen() {
    const Picker = (window as PickerWindow).EyeDropper
    if (!Picker) return
    try {
      const picked = await new Picker().open()
      change({ color: picked.sRGBHex })
    } catch {
      // the user pressed Escape
    }
  }

  /** Moves the finished picture out of the scratch folder and hands it over as a replacement. */
  async function match(): Promise<MatchedTexture | undefined> {
    const tex = texture.value
    const drawn = result.value
    if (!tex || !drawn || !canApply.value) return undefined
    isApplying.value = true
    try {
      const path = await keepBannerRender(drawn.path)
      usedCovers.set(tex.id, { patches: patches.value, keptPath: path })
      saveCovers(usedCovers)
      return {
        texture: tex,
        sourcePath: path,
        previewUrl: await previewReplacementImage(path),
        sourceWidth: drawn.width,
        sourceHeight: drawn.height,
        hasDimensionMismatch: false,
      }
    } catch (err) {
      error.value = String(err)
      return undefined
    } finally {
      isApplying.value = false
    }
  }

  function boxStyle(region: TextureRegion) {
    const tex = texture.value
    if (!tex) return {}
    const pct = (value: number, total: number) => `${(value / total) * 100}%`
    return {
      left: pct(region.x, tex.width),
      top: pct(region.y, tex.height),
      width: pct(region.width, tex.width),
      height: pct(region.height, tex.height),
    }
  }

  return {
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
    startHold,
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
    canUndo,
    canRedo,
    undo,
    redo,
    moves,
    canMoveInside,
    centre,
    nudge,
  }
}

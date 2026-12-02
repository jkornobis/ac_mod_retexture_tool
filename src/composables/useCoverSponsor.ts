import { computed, type Ref, ref, watch } from 'vue'
import { coverSponsor, findSign, keepBannerRender, previewReplacementImage } from '@/lib/tauri'
import type { CoveredTexture, CoverPatch, MatchedTexture, Texture, TextureRegion } from '@/types/index'
import { stockSourceFor, useBannerLibrary } from './useBannerLibrary'

/** A box smaller than this, in texture pixels, is a slip of the hand. */
const MIN_BOX = 8
const START_SCALE = 0.9

type Point = { x: number; y: number }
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
  }

  function start() {
    discard()
    fromOriginal.value = false
    logoQuery.value = ''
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
      const url = await previewReplacementImage(drawn.path)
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
  function pointOf(event: PointerEvent): Point | undefined {
    const tex = texture.value
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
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

  function moveDrag(event: PointerEvent) {
    const here = drag.value && pointOf(event)
    if (drag.value && here) ghost.value = boxBetween(drag.value, here)
  }

  function endDrag(event: PointerEvent) {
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

  function addCover(region: TextureRegion) {
    notice.value = undefined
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
      },
    ]
    selected.value = patches.value.length - 1
    redraw()
  }

  function change(update: Partial<CoverPatch>) {
    patches.value = patches.value.map((p, i) => (i === selected.value ? { ...p, ...update } : p))
    redraw()
  }

  function remove() {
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
  }
}

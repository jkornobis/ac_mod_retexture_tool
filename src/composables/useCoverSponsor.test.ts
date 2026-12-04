import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { Texture } from '@/types/index'

vi.mock('@/lib/tauri', () => ({
  coverSponsor: vi.fn(),
  findSign: vi.fn(),
  keepBannerRender: vi.fn(),
  previewReplacementImage: vi.fn(),
  scanBannerLibrary: vi.fn(),
  renderBanner: vi.fn(),
  detectTextureBoards: vi.fn(),
  clearBannerPreviews: vi.fn(),
  saveBannerToLibrary: vi.fn(),
}))

import { coverSponsor, findSign, keepBannerRender, previewReplacementImage } from '@/lib/tauri'
import { hasRememberedCover, useCoverSponsor } from './useCoverSponsor'

const texture = {
  id: 't1',
  name: 'wall.dds',
  path: '/mods/track/track.kn5',
  source: 'kn5',
  category: 'props',
  width: 2048,
  height: 1024,
} as Texture

const flush = () => new Promise((r) => setTimeout(r, 0))

/** A pointer event on a picture shown at a quarter of the texture's size. */
function at(x: number, y: number) {
  return {
    clientX: x,
    clientY: y,
    pointerId: 1,
    preventDefault: () => {},
    currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 512, height: 256 }) },
  } as unknown as PointerEvent
}

function setup(over: Partial<Texture> = {}) {
  return useCoverSponsor(ref({ ...texture, ...over } as Texture), ref('/mods/track'))
}

function draw(cover: ReturnType<typeof setup>, from: [number, number], to: [number, number]) {
  cover.startDrag(at(...from))
  cover.moveDrag(at(...to))
  cover.endDrag(at(...to))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(coverSponsor).mockImplementation(async (r) => ({
    path: '/out/cover.png',
    width: 2048,
    height: 1024,
    colors: r.patches.map((p) => p.color ?? '#8c1e29'),
    cutouts: r.patches.map(() => false),
  }))
  vi.mocked(previewReplacementImage).mockImplementation(async (p) => `data:${p}`)
  vi.mocked(keepBannerRender).mockImplementation(async (p) => p.replace('/out/', '/kept/'))
})

describe('useCoverSponsor', () => {
  it('turns a drag on the picture into a box in texture pixels and draws it', async () => {
    const cover = setup()

    draw(cover, [100, 50], [20, 10])
    await flush()

    expect(coverSponsor).toHaveBeenCalledWith({
      patches: [{ region: { x: 80, y: 40, width: 320, height: 160 }, scale: 0.9 }],
      stock: { source: 'kn5', kn5Path: '/mods/track/track.kn5', textureName: 'wall.dds' },
      basePath: undefined,
      textureName: 'wall.dds',
    })
    expect(cover.currentColour.value).toBe('#8c1e29')
    expect(cover.canApply.value).toBe(true)
  })

  it('boxes the sign found under a click, and a second click on it only picks it', async () => {
    vi.mocked(findSign).mockResolvedValue({ x: 20, y: 40, width: 900, height: 200 })
    const cover = setup()

    draw(cover, [100, 50], [100, 50])
    await flush()
    draw(cover, [110, 52], [110, 52])
    await flush()

    expect(findSign).toHaveBeenCalledTimes(1)
    expect(vi.mocked(findSign).mock.calls[0][0]).toEqual({ x: 400, y: 200 })
    expect(cover.patches.value.map((p) => p.region)).toEqual([
      { x: 20, y: 40, width: 900, height: 200 },
    ])
  })

  it('says so when a click finds no sign', async () => {
    vi.mocked(findSign).mockResolvedValue(null)
    const cover = setup()

    draw(cover, [100, 50], [100, 50])
    await flush()

    expect(cover.patches.value).toEqual([])
    expect(cover.notice.value).toContain('No sign found')
  })

  it('lets each box keep its own design, and starts a new one like the last', async () => {
    const cover = setup()
    draw(cover, [0, 0], [100, 50])
    cover.change({ whole: true, logoPath: '/lib/banner.png', logoColor: 'inverted' })
    draw(cover, [200, 0], [300, 50])
    cover.change({ whole: false, logoPath: '/lib/other.png', logoColor: 'original' })
    await flush()

    expect(cover.patches.value[0]).toMatchObject({ whole: true, logoColor: 'inverted' })
    expect(cover.patches.value[1]).toMatchObject({ whole: false, logoPath: '/lib/other.png' })
  })

  it('goes back and forward through boxes and changes, and a new change ends the forward steps', async () => {
    const cover = setup()
    draw(cover, [0, 0], [100, 50])
    draw(cover, [200, 0], [300, 50])
    cover.change({ color: '#111111' })
    cover.change({ color: '#222222' })
    await flush()

    cover.undo()
    expect(cover.patches.value).toHaveLength(2)
    expect(cover.patches.value[1].color).toBeUndefined()
    cover.undo()
    expect(cover.patches.value).toHaveLength(1)
    expect(cover.canRedo.value).toBe(true)

    cover.redo()
    expect(cover.patches.value).toHaveLength(2)

    cover.change({ scale: 0.5 })
    expect(cover.canRedo.value).toBe(false)
    cover.undo()
    cover.undo()
    cover.undo()
    expect(cover.patches.value).toEqual([])
    expect(cover.canUndo.value).toBe(false)
  })

  it('brings the boxes back when a covered texture is opened again, drawn on the original', async () => {
    const first = setup({ id: 'again' })
    draw(first, [0, 0], [100, 50])
    await flush()
    const matched = await first.match()

    const second = setup({
      id: 'again',
      replacement: { sourcePath: matched?.sourcePath ?? '', previewUrl: '', width: 2048, height: 1024 },
    })
    second.start()
    await flush()

    expect(hasRememberedCover({ ...texture, id: 'again', replacement: { sourcePath: matched?.sourcePath ?? '', previewUrl: '', width: 1, height: 1 } } as Texture)).toBe(true)
    expect(second.patches.value).toHaveLength(1)
    expect(second.fromOriginal.value).toBe(true)
    draw(second, [200, 0], [300, 50])
    expect(second.patches.value).toHaveLength(2)
  })

  it('moves and resizes the chosen box, as one undoable step each, and never leaves the texture', async () => {
    const cover = setup()
    draw(cover, [0, 0], [100, 50])
    await flush()
    const stage = at(0, 0).currentTarget
    const held = (x: number, y: number) =>
      ({ ...at(x, y), currentTarget: { ...stage, closest: () => stage, setPointerCapture: () => {} } }) as unknown as PointerEvent
    const region = () => cover.patches.value[0].region

    cover.startHold(held(50, 25), 'move')
    cover.moveDrag(at(60, 35))
    cover.endDrag(at(60, 35))
    expect(region()).toEqual({ x: 40, y: 40, width: 400, height: 200 })

    cover.startHold(held(110, 60), 'se')
    cover.moveDrag(at(120, 70))
    cover.endDrag(at(120, 70))
    expect(region()).toEqual({ x: 40, y: 40, width: 440, height: 240 })

    cover.startHold(held(10, 10), 'nw')
    cover.moveDrag(at(0, 0))
    cover.endDrag(at(0, 0))
    expect(region()).toEqual({ x: 0, y: 0, width: 480, height: 280 })

    cover.undo()
    expect(region()).toEqual({ x: 40, y: 40, width: 440, height: 240 })
    cover.undo()
    cover.undo()
    expect(region()).toEqual({ x: 0, y: 0, width: 400, height: 200 })
  })

  it('moves the picture inside its box, not the box, as one undoable step', async () => {
    const { useBannerLibrary } = await import('./useBannerLibrary')
    useBannerLibrary().banners.value = [
      { id: 'wide', name: 'wide', path: '/lib/wide.png', width: 800, height: 100 },
    ]
    const cover = setup()
    draw(cover, [0, 0], [100, 50])
    cover.change({ whole: true, logoPath: '/lib/wide.png', fit: 'cover' })
    await flush()
    const stage = at(0, 0).currentTarget
    const held = (x: number, y: number) =>
      ({ ...at(x, y), currentTarget: { ...stage, closest: () => stage, setPointerCapture: () => {} } }) as unknown as PointerEvent
    const region = { ...cover.patches.value[0].region }

    expect(cover.canMoveInside.value).toBe(true)
    cover.startHold(held(50, 25), 'inside')
    cover.moveDrag(at(40, 25))
    cover.endDrag(at(40, 25))

    expect(cover.patches.value[0].region).toEqual(region)
    expect(cover.patches.value[0].alignX).toBeGreaterThan(0.5)
    cover.undo()
    expect(cover.patches.value[0].alignX).toBeUndefined()
  })

  it('nudges the chosen box with the arrow keys, one undoable run at a time', async () => {
    const cover = setup()
    draw(cover, [0, 0], [100, 50])
    await flush()

    cover.nudge(10, 0)
    cover.nudge(10, 0)

    expect(cover.patches.value[0].region.x).toBe(20)
    cover.undo()
    expect(cover.patches.value[0].region.x).toBe(0)
  })

  it('ignores a sliver', async () => {
    const cover = setup()

    draw(cover, [100, 50], [101, 90])
    await flush()

    expect(cover.patches.value).toEqual([])
    expect(coverSponsor).not.toHaveBeenCalled()
  })

  it('gives the next cover the same logo and lets each one be changed or removed', async () => {
    const cover = setup()
    draw(cover, [0, 0], [100, 50])
    cover.change({ logoPath: '/lib/logo.png', scale: 0.5 })
    draw(cover, [200, 0], [300, 50])
    await flush()

    expect(cover.patches.value[1]).toMatchObject({ logoPath: '/lib/logo.png', scale: 0.5 })
    cover.change({ color: '#102030' })
    expect(cover.currentColour.value).toBe('#102030')
    cover.remove()
    expect(cover.patches.value).toHaveLength(1)
    expect(cover.selected.value).toBe(0)
  })

  it('draws on the banner already queued unless the original is asked for', async () => {
    const queued = { sourcePath: '/queued.png' } as Texture['replacement']
    const cover = setup({ replacement: queued })

    draw(cover, [0, 0], [100, 50])
    await flush()
    expect(vi.mocked(coverSponsor).mock.lastCall?.[0].basePath).toBe('/queued.png')

    cover.fromOriginal.value = true
    await flush()
    expect(vi.mocked(coverSponsor).mock.lastCall?.[0].basePath).toBeUndefined()
  })

  it('ends on the newest covers when changes arrive while it is drawing', async () => {
    const cover = setup()

    draw(cover, [0, 0], [100, 50])
    cover.change({ color: '#111111' })
    cover.change({ color: '#222222' })
    await flush()
    await flush()

    expect(vi.mocked(coverSponsor).mock.lastCall?.[0].patches[0].color).toBe('#222222')
    expect(cover.canApply.value).toBe(true)
  })

  it('hands the finished picture over as a replacement, kept out of the scratch folder', async () => {
    const cover = setup()
    draw(cover, [0, 0], [100, 50])
    await flush()

    const matched = await cover.match()

    expect(matched).toMatchObject({ sourcePath: '/kept/cover.png', hasDimensionMismatch: false })
  })

  it('cannot be applied when the drawing fails, and says why', async () => {
    vi.mocked(coverSponsor).mockRejectedValue('Not found: wall.dds')
    const cover = setup()

    draw(cover, [0, 0], [100, 50])
    await flush()

    expect(cover.error.value).toContain('Not found')
    expect(cover.canApply.value).toBe(false)
    expect(await cover.match()).toBeUndefined()
  })
})

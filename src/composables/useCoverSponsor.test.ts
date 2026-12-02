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
import { useCoverSponsor } from './useCoverSponsor'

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

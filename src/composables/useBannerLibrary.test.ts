import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BannerEntry, Texture } from '@/types/index'
import { resetBannerLibrary, useBannerLibrary } from './useBannerLibrary'

vi.mock('@/lib/tauri', () => ({
  scanBannerLibrary: vi.fn(),
  renderBanner: vi.fn(),
  previewReplacementImage: vi.fn(),
  keepBannerRender: vi.fn(),
  clearBannerPreviews: vi.fn(),
}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {
    backdrop: '#ffffff',
    fit: 'stretch',
    backgroundPath: null,
    theme: 'colour',
    flagFit: 'cover',
    flagAlignX: 0.5,
    flagAlignY: 0.5,
    flagScalePercent: 100,
    logoColor: 'original',
    logoTurn: 'auto',
    turn: 'cw',
    pattern: 'stripes',
    patternColor: '#000000',
    patternCells: 8,
    clothOn: false,
    clothStyle: 'satin',
    clothWindy: 40,
    clothZoom: 100,
    clothStretch: 0,
    lines: 'none',
    linesCount: 48,
    linesShift: 0,
    foldsOverLogo: false,
    tutorialSeen: false,
    alignX: 0.5,
    alignY: 0.5,
    scalePercent: 100,
    keepStockTransparency: true,
  },
  loadBannerFolder: vi.fn(),
  saveBannerFolder: vi.fn(),
  loadBannerSettings: vi.fn(),
  saveBannerSettings: vi.fn(),
}))

import {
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
  scanBannerLibrary,
} from '@/lib/tauri'

const DEFAULTS = {
  backdrop: '#ffffff',
  fit: 'stretch',
  backgroundPath: null,
  theme: 'colour',
  flagFit: 'cover',
  flagAlignX: 0.5,
  flagAlignY: 0.5,
  flagScalePercent: 100,
  logoColor: 'original',
    logoTurn: 'auto',
  turn: 'cw',
  pattern: 'stripes',
  patternColor: '#000000',
  patternCells: 8,
  clothOn: false,
  clothStyle: 'satin',
  clothWindy: 40,
  clothZoom: 100,
  clothStretch: 0,
  lines: 'none',
  linesCount: 48,
  linesShift: 0,
  foldsOverLogo: false,
  tutorialSeen: false,
  alignX: 0.5,
  alignY: 0.5,
  scalePercent: 100,
  keepStockTransparency: true,
} as const

const wide: BannerEntry = {
  id: 'wide',
  name: 'wide',
  path: '/lib/wide.png',
  width: 400,
  height: 100,
}
const square: BannerEntry = { id: 'sq', name: 'sq', path: '/lib/sq.png', width: 100, height: 100 }

const kn5Texture = {
  id: 't1',
  name: 'board.dds',
  path: '/mods/track/track.kn5',
  source: 'kn5',
  category: 'props',
  width: 512,
  height: 128,
} as Texture

const rendered = { path: '/out/x.png', width: 512, height: 128 }

beforeEach(() => {
  vi.clearAllMocks()
  resetBannerLibrary()
  vi.mocked(scanBannerLibrary).mockResolvedValue([square, wide])
  vi.mocked(previewReplacementImage).mockImplementation(async (p) => `data:${p}`)
  vi.mocked(loadBannerSettings).mockResolvedValue({ ...DEFAULTS })
  vi.mocked(renderBanner).mockResolvedValue(rendered)
  vi.mocked(keepBannerRender).mockImplementation(async (p) => p.replace('/out/', '/kept/'))
  vi.mocked(clearBannerPreviews).mockResolvedValue(undefined)
})

describe('useBannerLibrary library', () => {
  it('restores the saved folder and loads its banners with thumbnails', async () => {
    vi.mocked(loadBannerFolder).mockResolvedValue('/lib')
    const library = useBannerLibrary()

    await library.restore()

    expect(library.folder.value).toBe('/lib')
    expect(library.banners.value).toEqual([square, wide])
    expect(library.thumbnails.value).toEqual({
      sq: 'data:/lib/sq.png',
      wide: 'data:/lib/wide.png',
    })
  })

  it('does nothing on restore when no folder was ever chosen', async () => {
    vi.mocked(loadBannerFolder).mockResolvedValue(undefined)
    const library = useBannerLibrary()

    await library.restore()

    expect(scanBannerLibrary).not.toHaveBeenCalled()
  })

  it('does not reload when the folder is already known', async () => {
    const library = useBannerLibrary()
    await library.chooseFolder('/lib')
    vi.mocked(scanBannerLibrary).mockClear()

    await library.restore()

    expect(scanBannerLibrary).not.toHaveBeenCalled()
  })

  it('saves the chosen folder and scans it', async () => {
    const library = useBannerLibrary()

    await library.chooseFolder('/new')

    expect(saveBannerFolder).toHaveBeenCalledWith('/new')
    expect(scanBannerLibrary).toHaveBeenCalledWith('/new')
  })

  it('reports a scan failure instead of throwing', async () => {
    vi.mocked(scanBannerLibrary).mockRejectedValue('folder not readable')
    const library = useBannerLibrary()

    await library.chooseFolder('/bad')

    expect(library.loadError.value).toBe('folder not readable')
    expect(library.banners.value).toEqual([])
    expect(library.isLoading.value).toBe(false)
  })

  it('keeps going when one thumbnail cannot be previewed', async () => {
    vi.mocked(previewReplacementImage).mockImplementation(async (p) => {
      if (p === '/lib/sq.png') throw new Error('corrupt')
      return `data:${p}`
    })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const library = useBannerLibrary()

    await library.chooseFolder('/lib')

    expect(library.thumbnails.value).toEqual({ wide: 'data:/lib/wide.png' })
  })

  it('ranks banners by closest shape first', async () => {
    const library = useBannerLibrary()
    await library.chooseFolder('/lib')

    const ranked = library.rankedFor(kn5Texture)

    expect(ranked.map((r) => r.banner.id)).toEqual(['wide', 'sq'])
    expect(ranked[0].stretch).toBe(0)
  })
})

describe('useBannerLibrary settings', () => {
  it('restores the saved settings', async () => {
    vi.mocked(loadBannerSettings).mockResolvedValue({
      backdrop: '#112233',
      fit: 'cover',
      keepStockTransparency: false,
    })
    const library = useBannerLibrary()

    await library.restore()

    expect(library.settings.value).toEqual({
      backdrop: '#112233',
      fit: 'cover',
      keepStockTransparency: false,
    })
  })

  it('merges a change into the settings and saves them all', async () => {
    const library = useBannerLibrary()

    await library.updateSettings({ fit: 'contain' })

    expect(library.settings.value).toEqual({ ...DEFAULTS, fit: 'contain' })
    expect(saveBannerSettings).toHaveBeenCalledWith({ ...DEFAULTS, fit: 'contain' })
  })
})

describe('useBannerLibrary render', () => {
  it('renders with the current options and the texture as the stock source', async () => {
    const library = useBannerLibrary()
    await library.updateSettings({
      backdrop: '#000000',
      fit: 'contain',
      alignX: 0,
      scalePercent: 50,
    })

    await library.render(kn5Texture, wide, '/mods/track')

    expect(renderBanner).toHaveBeenCalledWith({
      bannerPath: '/lib/wide.png',
      width: 512,
      height: 128,
      backdrop: '#000000',
      fit: 'contain',
      logoColor: 'original',
    logoTurn: 'auto',
      turn: 'cw',
      backgroundFit: 'cover',
      backgroundPlacement: { alignX: 0.5, alignY: 0.5, scale: 1 },
      clothStyle: 'satin',
      clothZoom: 1,
      clothStretch: 0,
      lines: 'none',
      linesCount: 48,
      linesShift: 0,
      foldsOverLogo: false,
      pattern: 'none',
      patternColor: '#000000',
      patternCells: 8,
      placement: { alignX: 0, alignY: 0.5, scale: 0.5 },
      textureName: 'board.dds',
      stock: { source: 'kn5', kn5Path: '/mods/track/track.kn5', textureName: 'board.dds' },
    })
  })

  it('reads skin textures from the mod folder', async () => {
    const skin = { ...kn5Texture, source: 'skin', path: '/mods/car/skins/a/body.dds' } as Texture
    const library = useBannerLibrary()

    await library.render(skin, wide, '/mods/car')

    expect(vi.mocked(renderBanner).mock.calls[0][0].stock).toEqual({
      source: 'skin',
      modPath: '/mods/car',
      filePath: '/mods/car/skins/a/body.dds',
    })
  })

  it('sends no stock source when keeping transparency is off', async () => {
    const library = useBannerLibrary()
    await library.updateSettings({ keepStockTransparency: false })

    await library.render(kn5Texture, wide, '/mods/track')

    expect(vi.mocked(renderBanner).mock.calls[0][0].stock).toBeUndefined()
  })

  it('sends no stock source for preview images, which are not real textures', async () => {
    const hero = { ...kn5Texture, category: 'preview' } as Texture
    const library = useBannerLibrary()

    await library.render(hero, wide, '/mods/track')

    expect(vi.mocked(renderBanner).mock.calls[0][0].stock).toBeUndefined()
  })

  it('turns a render into a match without a dimension warning', async () => {
    const library = useBannerLibrary()

    const match = await library.matchFor(kn5Texture, rendered)

    expect(match).toEqual({
      texture: kn5Texture,
      sourcePath: '/out/x.png',
      previewUrl: 'data:/out/x.png',
      sourceWidth: 512,
      sourceHeight: 128,
      hasDimensionMismatch: false,
    })
  })
})

describe('useBannerLibrary applying to several textures', () => {
  const second = { ...kn5Texture, id: 't2', name: 'other.dds', width: 256, height: 64 } as Texture

  it('renders each texture at its own size and keeps every result', async () => {
    vi.mocked(renderBanner).mockImplementation(async (r) => ({
      path: `/out/${r.textureName}.png`,
      width: r.width,
      height: r.height,
    }))
    const library = useBannerLibrary()

    const matches = await library.matchesFor([kn5Texture, second], wide, '/mods/track')

    expect(matches.map((m) => [m.texture.id, m.sourcePath, m.sourceWidth])).toEqual([
      ['t1', '/kept/board.dds.png', 512],
      ['t2', '/kept/other.dds.png', 256],
    ])
    expect(keepBannerRender).toHaveBeenCalledTimes(2)
  })

  it('reuses the render already made for the previewed texture', async () => {
    const library = useBannerLibrary()

    await library.matchesFor([kn5Texture, second], wide, '/mods/track', {
      textureId: 't1',
      rendered,
    })

    expect(renderBanner).toHaveBeenCalledTimes(1)
    expect(vi.mocked(renderBanner).mock.calls[0][0].textureName).toBe('other.dds')
  })

  it('stops and reports when a render fails', async () => {
    vi.mocked(renderBanner).mockRejectedValue('render failed')
    const library = useBannerLibrary()

    await expect(library.matchesFor([kn5Texture], wide, '/mods/track')).rejects.toBe(
      'render failed',
    )
    expect(keepBannerRender).not.toHaveBeenCalled()
  })

  it('discards scratch previews, and only warns if that fails', async () => {
    vi.mocked(clearBannerPreviews).mockRejectedValueOnce(new Error('locked'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const library = useBannerLibrary()

    library.discardPreviews()
    await new Promise((r) => setTimeout(r, 0))

    expect(clearBannerPreviews).toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
  })
})

describe('useBannerLibrary history', () => {
  it('steps back and forward through changes, one step per drag', async () => {
    const { settings, updateSettings, undo, redo, canUndo, canRedo } = useBannerLibrary()
    expect(canUndo.value).toBe(false)

    await updateSettings({ clothWindy: 20 })
    await updateSettings({ clothWindy: 30 })
    await updateSettings({ clothWindy: 70 })
    await updateSettings({ backdrop: '#123456' })

    await undo()
    expect(settings.value.backdrop).not.toBe('#123456')
    expect(settings.value.clothWindy).toBe(70)
    await undo()
    expect(settings.value.clothWindy).not.toBe(20)
    expect(canRedo.value).toBe(true)

    await redo()
    expect(settings.value.clothWindy).toBe(70)
  })

  it('forgets what can be redone once something new is changed', async () => {
    const { updateSettings, undo, canRedo } = useBannerLibrary()
    await updateSettings({ backdrop: '#111111' })
    await undo()
    expect(canRedo.value).toBe(true)

    await updateSettings({ backdrop: '#222222' })

    expect(canRedo.value).toBe(false)
  })

  it('does nothing when there is nothing to undo or redo', async () => {
    const { settings, undo, redo } = useBannerLibrary()
    const before = settings.value

    await undo()
    await redo()

    expect(settings.value).toBe(before)
  })
})

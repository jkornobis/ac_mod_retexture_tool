import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BannerEntry, Texture } from '@/types/index'
import { resetBannerLibrary, useBannerLibrary } from './useBannerLibrary'

vi.mock('@/lib/tauri', () => ({
  scanBannerLibrary: vi.fn(),
  renderBanner: vi.fn(),
  previewReplacementImage: vi.fn(),
  keepBannerRender: vi.fn(),
  clearBannerPreviews: vi.fn(),
  detectTextureBoards: vi.fn(),
  defaultBannerFolder: vi.fn(async () => null),
  loadBannerRecipe: vi.fn(async () => null),
  saveBannerRecipe: vi.fn(async () => undefined),
  saveBannerToLibrary: vi.fn(async () => ({ path: '/lib/new.png', folder: '/lib' })),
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
  loadTextureCuts: vi.fn(async () => undefined),
  saveTextureCuts: vi.fn(async () => undefined),
  bumpUsage: vi.fn(async () => undefined),
}))

import {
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
  loadBannerRecipe,
  saveBannerRecipe,
  saveBannerToLibrary,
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

describe('useBannerLibrary recipes and folder', () => {
  beforeEach(() => {
    vi.mocked(saveBannerRecipe).mockResolvedValue(undefined)
    vi.mocked(saveBannerToLibrary).mockResolvedValue({ path: '/lib/new.png', folder: '/lib' })
  })

  it('finds the default folder again when the app forgot its folder', async () => {
    vi.mocked(loadBannerFolder).mockResolvedValue(undefined)
    vi.mocked(defaultBannerFolder).mockResolvedValue('/lib/default')
    vi.mocked(scanBannerLibrary).mockResolvedValue([])
    vi.mocked(previewReplacementImage).mockResolvedValue('data:x')
    const library = useBannerLibrary()

    await library.restore()

    expect(library.folder.value).toBe('/lib/default')
    expect(library.wasRestored.value).toBe(true)
    expect(saveBannerFolder).toHaveBeenCalledWith('/lib/default')
  })

  it('keeps the design beside a banner saved to the library', async () => {
    vi.mocked(scanBannerLibrary).mockResolvedValue([])
    const library = useBannerLibrary()
    library.folder.value = '/lib'

    await library.saveToLibrary({ path: '/out/r.png', width: 10, height: 5 })

    const [path, recipe] = vi.mocked(saveBannerRecipe).mock.calls[0]
    expect(path).toBe('/lib/new.png')
    expect(JSON.parse(recipe)).toMatchObject({ fit: 'stretch' })
    expect(saveBannerToLibrary).toHaveBeenCalled()
  })

  it('puts a banner design back into the settings, and says when there is none', async () => {
    const library = useBannerLibrary()
    vi.mocked(loadBannerRecipe).mockResolvedValueOnce(JSON.stringify({ fit: 'cover', backdrop: '#123456' }))

    expect(await library.openRecipe(wide)).toBe(true)
    expect(library.settings.value).toMatchObject({ fit: 'cover', backdrop: '#123456' })

    vi.mocked(loadBannerRecipe).mockResolvedValueOnce(null)
    expect(await library.openRecipe(wide)).toBe(false)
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
      keepAlpha: true,
      ownShape: false,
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

  it('still sends the original when keeping transparency is off, so its dirt is kept', async () => {
    const library = useBannerLibrary()
    await library.updateSettings({ keepStockTransparency: false })

    await library.render(kn5Texture, wide, '/mods/track')

    const request = vi.mocked(renderBanner).mock.calls[0][0]
    expect(request.stock).toBeDefined()
    expect(request.keepAlpha).toBe(false)
  })

  it('lets a cut-out texture bring the shape of the new banner, unless the old one is wanted', async () => {
    vi.mocked(detectTextureBoards).mockResolvedValue([
      { x: 0, y: 0, width: 512, height: 128, cutout: true },
    ])
    const library = useBannerLibrary()
    await library.findBoards(kn5Texture, '/mods/track')

    await library.render(kn5Texture, wide, '/mods/track')
    library.keepShape.value = true
    await library.render(kn5Texture, wide, '/mods/track')

    const [own, kept] = vi.mocked(renderBanner).mock.calls.map((c) => c[0])
    expect(own.ownShape).toBe(true)
    expect(kept.ownShape).toBe(false)
  })

  it('looks for a shared layout among the other textures of the same size', async () => {
    vi.mocked(detectTextureBoards).mockResolvedValue([])
    const twin = { ...kn5Texture, id: 't2', name: 'twin.dds' } as Texture
    const smaller = { ...kn5Texture, id: 't3', name: 'small.dds', width: 256 } as Texture

    await useBannerLibrary().findBoards(kn5Texture, '/mods/track', [kn5Texture, twin, smaller])

    expect(vi.mocked(detectTextureBoards).mock.calls[0][1]).toEqual([
      { source: 'kn5', kn5Path: '/mods/track/track.kn5', textureName: 'twin.dds' },
    ])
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

describe('useBannerLibrary quick and advanced', () => {
  it('draws the same pixels in both, because the switch only hides controls', async () => {
    const library = useBannerLibrary()
    await library.updateSettings({ fit: 'contain', scalePercent: 60, lines: 'none' })

    await library.setAdvanced(false)
    await library.render(kn5Texture, wide, '/mods/track')
    await library.setAdvanced(true)
    await library.render(kn5Texture, wide, '/mods/track')

    const [quick, advanced] = vi.mocked(renderBanner).mock.calls.map((c) => c[0])
    expect(advanced).toEqual(quick)
  })

  it('counts which steps an edit touched, without stopping the edit when counting fails', async () => {
    const library = useBannerLibrary()

    await library.updateSettings({ scalePercent: 70 })
    expect(bumpUsage).toHaveBeenCalled()

    vi.mocked(bumpUsage).mockRejectedValueOnce(new Error('no store'))
    await library.updateSettings({ scalePercent: 80 })
    expect(library.settings.value.scalePercent).toBe(80)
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

describe('useBannerLibrary boards', () => {
  const top = { x: 0, y: 0, width: 512, height: 64 }
  const bottom = { x: 0, y: 64, width: 512, height: 64 }

  it('offers the boards of a texture that packs several', async () => {
    vi.mocked(detectTextureBoards).mockResolvedValue([top, bottom])
    const library = useBannerLibrary()

    await library.findBoards(kn5Texture, '/mods/track')

    expect(library.boards.value).toEqual([top, bottom])
    expect(detectTextureBoards).toHaveBeenCalledWith(
      { source: 'kn5', kn5Path: '/mods/track/track.kn5', textureName: 'board.dds' },
      [],
    )
  })

  it('offers the texture as one board when it packs no others, and nothing when it cannot be read', async () => {
    const library = useBannerLibrary()
    vi.mocked(detectTextureBoards).mockResolvedValue([{ x: 0, y: 0, width: 512, height: 128 }])
    await library.findBoards(kn5Texture, '/mods/track')
    expect(library.boards.value).toEqual([{ x: 0, y: 0, width: 512, height: 128 }])

    vi.mocked(detectTextureBoards).mockRejectedValue('unreadable')
    await library.findBoards(kn5Texture, '/mods/track')
    expect(library.boards.value).toEqual([])
  })

  it('cuts a board where the user clicked and lets go of the chosen board it came from', async () => {
    vi.mocked(detectTextureBoards).mockResolvedValue([{ x: 0, y: 0, width: 512, height: 128 }])
    const library = useBannerLibrary()
    await library.findBoards(kn5Texture, '/mods/track')
    library.part.value = library.boards.value[0]

    const cut = library.cutBoard(library.boards.value[0], 'vertical', 256)

    expect(cut).toBe(true)
    expect(library.boards.value).toEqual([
      { x: 0, y: 0, width: 256, height: 128 },
      { x: 256, y: 0, width: 256, height: 128 },
    ])
    expect(library.part.value).toBeUndefined()
  })

  it('leaves the boards alone when a cut would leave a sliver', async () => {
    vi.mocked(detectTextureBoards).mockResolvedValue([top, bottom])
    const library = useBannerLibrary()
    await library.findBoards(kn5Texture, '/mods/track')

    expect(library.cutBoard(top, 'vertical', 8)).toBe(false)
    expect(library.boards.value).toEqual([top, bottom])
  })

  it('goes back to the boards it found on its own', async () => {
    vi.mocked(detectTextureBoards).mockResolvedValue([top, bottom])
    const library = useBannerLibrary()
    await library.findBoards(kn5Texture, '/mods/track')
    library.cutBoard(top, 'vertical', 256)

    library.restoreBoards()

    expect(library.boards.value).toEqual([top, bottom])
  })

  it('remembers the cuts of a texture and uses them the next time it is opened', async () => {
    vi.mocked(detectTextureBoards).mockResolvedValue([top, bottom])
    const library = useBannerLibrary()
    await library.findBoards(kn5Texture, '/mods/track')

    library.cutBoard(top, 'vertical', 256)

    const saved = vi.mocked(saveTextureCuts).mock.calls[0]
    expect(saved[0]).toBe('/mods/track/track.kn5|board.dds')
    expect(saved[1]).toHaveLength(3)

    vi.mocked(loadTextureCuts).mockResolvedValueOnce(saved[1])
    await library.findBoards(kn5Texture, '/mods/track')
    expect(library.boards.value).toHaveLength(3)
  })

  it('ignores remembered cuts that no longer fit the texture, and forgets them on reset', async () => {
    vi.mocked(detectTextureBoards).mockResolvedValue([top, bottom])
    vi.mocked(loadTextureCuts).mockResolvedValueOnce([{ x: 0, y: 0, width: 4096, height: 64 }])
    const library = useBannerLibrary()

    await library.findBoards(kn5Texture, '/mods/track')
    expect(library.boards.value).toEqual([top, bottom])

    library.restoreBoards()
    expect(saveTextureCuts).toHaveBeenLastCalledWith('/mods/track/track.kn5|board.dds', undefined)
  })

  it('does not look for boards in a preview image', async () => {
    const hero = { ...kn5Texture, category: 'preview' } as Texture
    const library = useBannerLibrary()

    await library.findBoards(hero, '/mods/track')

    expect(detectTextureBoards).not.toHaveBeenCalled()
  })

  it('dresses only the chosen board and keeps the stock transparency of the whole texture', async () => {
    const library = useBannerLibrary()
    await library.updateSettings({ keepStockTransparency: false })
    library.part.value = bottom

    await library.render(kn5Texture, wide, '/mods/track')

    const request = vi.mocked(renderBanner).mock.calls[0][0]
    expect(request.region).toEqual(bottom)
    expect(request.width).toBe(512)
    expect(request.height).toBe(128)
    expect(request.stock).toEqual({
      source: 'kn5',
      kn5Path: '/mods/track/track.kn5',
      textureName: 'board.dds',
    })
  })

  it('adds a board to what an earlier board already made', async () => {
    const dressed = {
      ...kn5Texture,
      replacement: { sourcePath: '/kept/first.png', previewUrl: 'data:x', width: 512, height: 128 },
    } as Texture
    const library = useBannerLibrary()
    library.part.value = bottom

    await library.render(dressed, wide, '/mods/track')

    expect(vi.mocked(renderBanner).mock.calls[0][0].basePath).toBe('/kept/first.png')
  })

  it('builds the next board on the one that was kept, not on the stock', async () => {
    const library = useBannerLibrary()
    library.part.value = top
    await library.keepPart({ path: '/out/top.png', width: 512, height: 128 })
    library.part.value = bottom

    await library.render(kn5Texture, wide, '/mods/track')

    expect(vi.mocked(renderBanner).mock.calls[0][0].basePath).toBe('/kept/top.png')
    expect(library.staged.value?.parts).toEqual([top])
  })

  it('forgets a kept part when its board is cut', async () => {
    vi.mocked(detectTextureBoards).mockResolvedValue([top, bottom])
    const library = useBannerLibrary()
    await library.findBoards(kn5Texture, '/mods/track')
    library.part.value = top
    await library.keepPart({ path: '/out/top.png', width: 512, height: 128 })

    library.cutBoard(top, 'vertical', 256)

    expect(library.staged.value?.parts).toEqual([])
  })

  it('renders the whole texture, from the stock, when no board is chosen', async () => {
    const dressed = {
      ...kn5Texture,
      replacement: { sourcePath: '/kept/first.png', previewUrl: 'data:x', width: 512, height: 128 },
    } as Texture
    const library = useBannerLibrary()

    await library.render(dressed, wide, '/mods/track')

    const request = vi.mocked(renderBanner).mock.calls[0][0]
    expect(request.region).toBeUndefined()
    expect(request.basePath).toBeUndefined()
  })
})

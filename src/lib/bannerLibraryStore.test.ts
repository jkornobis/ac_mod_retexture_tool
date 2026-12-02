import { beforeEach, describe, expect, it } from 'vitest'
import { clearMockStore } from '@/__mocks__/tauri-store'
import {
  DEFAULT_BANNER_SETTINGS,
  loadBannerFolder,
  loadBannerSettings,
  saveBannerFolder,
  saveBannerSettings,
} from './bannerLibraryStore'

beforeEach(() => {
  clearMockStore()
})

describe('bannerLibraryStore folder', () => {
  it('returns undefined before a folder was ever saved', async () => {
    expect(await loadBannerFolder()).toBeUndefined()
  })

  it('returns the folder that was saved', async () => {
    await saveBannerFolder('/my/banners')
    expect(await loadBannerFolder()).toBe('/my/banners')
  })
})

describe('bannerLibraryStore settings', () => {
  it('starts from the defaults', async () => {
    expect(await loadBannerSettings()).toEqual(DEFAULT_BANNER_SETTINGS)
  })

  it('remembers saved settings', async () => {
    const settings = {
      backdrop: '#000000',
      fit: 'contain',
      backgroundPath: '/flags/a.png',
      theme: 'colour',
      flagFit: 'contain',
      flagAlignX: 1,
      flagAlignY: 0,
      flagScalePercent: 150,
      logoColor: 'white',
      logoTurn: 'auto',
      turn: 'ccw',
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
      lastLogoId: null,
      tutorialSeen: false,
      alignX: 0,
      alignY: 1,
      scalePercent: 60,
      keepStockTransparency: false,
      advanced: true,
    } as const
    await saveBannerSettings(settings)
    expect(await loadBannerSettings()).toEqual(settings)
  })

  it('turns the old flag theme into the colour, since the flag is now a layer of its own', async () => {
    await saveBannerSettings({ ...DEFAULT_BANNER_SETTINGS, theme: 'image' } as never)

    expect((await loadBannerSettings()).theme).toBe('colour')
  })

  it('fills in fields that an older save did not have', async () => {
    await saveBannerSettings({ backdrop: '#123456' } as never)
    expect(await loadBannerSettings()).toEqual({ ...DEFAULT_BANNER_SETTINGS, backdrop: '#123456' })
  })
})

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
      blend: 'normal',
      alignX: 0,
      alignY: 1,
      scalePercent: 60,
      keepStockTransparency: false,
    } as const
    await saveBannerSettings(settings)
    expect(await loadBannerSettings()).toEqual(settings)
  })

  it('fills in fields that an older save did not have', async () => {
    await saveBannerSettings({ backdrop: '#123456' } as never)
    expect(await loadBannerSettings()).toEqual({ ...DEFAULT_BANNER_SETTINGS, backdrop: '#123456' })
  })
})

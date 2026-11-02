import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerFitControls from './BannerFitControls.vue'

vi.mock('@/lib/tauri', () => ({
  scanBannerLibrary: vi.fn(),
  renderBanner: vi.fn(),
  previewReplacementImage: vi.fn(),
}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: { backdrop: '#ffffff', fit: 'stretch', keepStockTransparency: true },
  loadBannerFolder: vi.fn(),
  saveBannerFolder: vi.fn(),
  loadBannerSettings: vi.fn(),
  saveBannerSettings: vi.fn(),
}))

import { saveBannerSettings } from '@/lib/bannerLibraryStore'

beforeEach(() => {
  vi.clearAllMocks()
  resetBannerLibrary()
})

async function settle() {
  await new Promise((r) => setTimeout(r, 0))
}

describe('BannerFitControls', () => {
  it('marks the current fit as pressed', () => {
    const wrapper = mount(BannerFitControls)
    const pressed = wrapper.findAll('[aria-label="Fit"] button[aria-pressed="true"]')
    expect(pressed.map((b) => b.text())).toEqual(['Stretch'])
  })

  it('changes and saves the fit', async () => {
    const wrapper = mount(BannerFitControls)

    await wrapper.findAll('[aria-label="Fit"] button')[1].trigger('click')
    await settle()

    expect(useBannerLibrary().settings.value.fit).toBe('contain')
    expect(saveBannerSettings).toHaveBeenCalledWith(expect.objectContaining({ fit: 'contain' }))
  })

  it('offers white and black in one click', async () => {
    const wrapper = mount(BannerFitControls)

    await wrapper.get('button[aria-label="Black"]').trigger('click')
    await settle()

    expect(useBannerLibrary().settings.value.backdrop).toBe('#000000')
    expect(wrapper.get('button[aria-label="Black"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('button[aria-label="White"]').attributes('aria-pressed')).toBe('false')
  })

  it('accepts any colour from the colour picker', async () => {
    const wrapper = mount(BannerFitControls)

    await wrapper.get('input[type="color"]').setValue('#336699')
    await settle()

    expect(useBannerLibrary().settings.value.backdrop).toBe('#336699')
    expect(saveBannerSettings).toHaveBeenCalledWith(
      expect.objectContaining({ backdrop: '#336699' }),
    )
  })

  it('toggles keeping the original transparency', async () => {
    const wrapper = mount(BannerFitControls)

    await wrapper.get('input[type="checkbox"]').setValue(false)
    await settle()

    expect(useBannerLibrary().settings.value.keepStockTransparency).toBe(false)
  })

  it('reports a save failure instead of throwing', async () => {
    vi.mocked(saveBannerSettings).mockRejectedValueOnce(new Error('disk full'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = mount(BannerFitControls)

    await wrapper.get('button[aria-label="Black"]').trigger('click')
    await settle()

    expect(log).toHaveBeenCalled()
  })
})

import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerPlacementControls from './BannerPlacementControls.vue'

vi.mock('@/lib/tauri', () => ({}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {
    backdrop: '#ffffff',
    fit: 'contain',
    alignX: 0.5,
    alignY: 0.5,
    scalePercent: 100,
    keepStockTransparency: true,
  },
  saveBannerSettings: vi.fn(),
}))

beforeEach(() => resetBannerLibrary())

describe('BannerPlacementControls', () => {
  it('marks the centre as the starting position', () => {
    const wrapper = mount(BannerPlacementControls)

    const pressed = wrapper.findAll('button[aria-pressed="true"]')
    expect(pressed).toHaveLength(1)
    expect(pressed[0].attributes('aria-label')).toBe('middle centre')
  })

  it('moves the banner to the clicked corner', async () => {
    const wrapper = mount(BannerPlacementControls)

    await wrapper.get('button[aria-label="top left"]').trigger('click')

    const { settings } = useBannerLibrary()
    expect([settings.value.alignX, settings.value.alignY]).toEqual([0, 0])
  })

  it('changes the size with the slider', async () => {
    const wrapper = mount(BannerPlacementControls)

    await wrapper.get('input[type="range"]').setValue('50')

    expect(useBannerLibrary().settings.value.scalePercent).toBe(50)
  })

  it('is switched off for stretch, which fills the texture', async () => {
    await useBannerLibrary().updateSettings({ fit: 'stretch' })
    const wrapper = mount(BannerPlacementControls)

    expect(wrapper.get('input[type="range"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
  })
})

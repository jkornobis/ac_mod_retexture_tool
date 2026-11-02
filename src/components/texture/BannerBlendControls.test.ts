import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerBlendControls from './BannerBlendControls.vue'

vi.mock('@/lib/tauri', () => ({}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: { backdrop: '#ffffff', fit: 'contain', blend: 'normal' },
  saveBannerSettings: vi.fn(),
}))

beforeEach(() => resetBannerLibrary())

describe('BannerBlendControls', () => {
  it('starts with the banner covering the background', () => {
    const wrapper = mount(BannerBlendControls)

    const pressed = wrapper.findAll('button[aria-pressed="true"]')
    expect(pressed).toHaveLength(1)
    expect(pressed[0].text()).toBe('Cover')
  })

  it('drops the white around a logo when asked', async () => {
    const wrapper = mount(BannerBlendControls)

    await wrapper.findAll('button')[1].trigger('click')

    expect(useBannerLibrary().settings.value.blend).toBe('multiply')
  })

  it('drops the black around a logo when asked', async () => {
    const wrapper = mount(BannerBlendControls)

    await wrapper.findAll('button')[2].trigger('click')

    expect(useBannerLibrary().settings.value.blend).toBe('screen')
  })
})

import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerLogoColourControls from './BannerLogoColourControls.vue'

vi.mock('@/lib/tauri', () => ({}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: { backdrop: '#ffffff', fit: 'stretch', logoColor: 'original' },
  saveBannerSettings: vi.fn(),
}))

beforeEach(() => resetBannerLibrary())

describe('BannerLogoColourControls', () => {
  it('starts with the logo as drawn', () => {
    const wrapper = mount(BannerLogoColourControls)

    const pressed = wrapper.findAll('button[aria-pressed="true"]')
    expect(pressed.map((b) => b.text())).toEqual(['As drawn'])
  })

  it('offers an inverted and a white version of the logo', async () => {
    const wrapper = mount(BannerLogoColourControls)
    const buttons = wrapper.findAll('button')

    expect(buttons.map((b) => b.text())).toEqual(['As drawn', 'Inverted', 'White'])

    await buttons[2].trigger('click')
    expect(useBannerLibrary().settings.value.logoColor).toBe('white')

    await buttons[1].trigger('click')
    expect(useBannerLibrary().settings.value.logoColor).toBe('inverted')
    expect(buttons[1].attributes('aria-pressed')).toBe('true')
  })
})

import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerLogoDirection from './BannerLogoDirection.vue'

vi.mock('@/lib/tauri', () => ({}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: { backdrop: '#ffffff', fit: 'stretch', logoTurn: 'auto' },
  saveBannerSettings: vi.fn(),
}))

beforeEach(() => resetBannerLibrary())

describe('BannerLogoDirection', () => {
  it('starts on Auto and lets the logo be left alone or turned by hand', async () => {
    const wrapper = mount(BannerLogoDirection)
    const buttons = wrapper.findAll('button')

    expect(buttons.map((b) => b.text())).toEqual(['Auto', 'As it is', 'Turn 90°'])
    expect(buttons[0].attributes('aria-pressed')).toBe('true')

    await buttons[2].trigger('click')
    expect(useBannerLibrary().settings.value.logoTurn).toBe('rotate')

    await buttons[1].trigger('click')
    expect(useBannerLibrary().settings.value.logoTurn).toBe('off')
  })
})

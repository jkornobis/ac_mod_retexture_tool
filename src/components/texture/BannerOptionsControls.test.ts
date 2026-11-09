import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerOptionsControls from './BannerOptionsControls.vue'

vi.mock('@/lib/tauri', () => ({}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {
    backdrop: '#ffffff',
    fit: 'stretch',
    turn: 'cw',
    keepStockTransparency: true,
  },
  saveBannerSettings: vi.fn(),
}))

beforeEach(() => resetBannerLibrary())

const settings = () => useBannerLibrary().settings.value

describe('BannerOptionsControls', () => {
  it('lets a tall flag be laid flat and turned either way, or left alone', async () => {
    const wrapper = mount(BannerOptionsControls, { props: { isTall: true } })
    const turns = wrapper.findAll('[aria-label="Turn"] button')

    expect(turns.map((b) => b.text())).toEqual(['Off', 'Turn right', 'Turn left'])
    expect(turns[1].attributes('aria-pressed')).toBe('true')

    await turns[2].trigger('click')
    expect(settings().turn).toBe('ccw')

    await turns[0].trigger('click')
    expect(settings().turn).toBe('none')
  })

  it('says there is nothing to turn on a wide texture', () => {
    const wrapper = mount(BannerOptionsControls, { props: { isTall: false } })

    expect(wrapper.text()).toContain('This texture is not tall, so there is nothing to turn.')
    expect(
      wrapper
        .findAll('[aria-label="Turn"] button')
        .every((b) => b.attributes('disabled') !== undefined),
    ).toBe(true)
  })

  it('toggles keeping the original transparency', async () => {
    const wrapper = mount(BannerOptionsControls, { props: { isTall: false } })

    await wrapper.get('input[type="checkbox"]').setValue(false)

    expect(settings().keepStockTransparency).toBe(false)
  })
})

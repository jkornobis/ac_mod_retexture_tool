import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerClothControls from './BannerClothControls.vue'

vi.mock('@/lib/tauri', () => ({}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {
    backdrop: '#ffffff',
    fit: 'contain',
    clothOn: false,
    clothWindy: 40,
    clothStyle: 'satin',
    clothZoom: 100,
    clothStretch: 0,
    lines: 'none',
    foldsOverLogo: false,
  },
  saveBannerSettings: vi.fn(),
}))

beforeEach(() => resetBannerLibrary())

const settings = () => useBannerLibrary().settings.value

describe('BannerClothControls', () => {
  it('starts flat, with the slider switched off', () => {
    const wrapper = mount(BannerClothControls)

    expect(settings().clothOn).toBe(false)
    expect(wrapper.get('input[type="range"]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).not.toContain('fine lines')
  })

  it('turns the cloth on and lets the wind be set', async () => {
    const wrapper = mount(BannerClothControls)

    await wrapper.findAll('input[type="checkbox"]')[0].setValue(true)
    await wrapper.get('input[type="range"]').setValue('80')

    expect(settings().clothOn).toBe(true)
    expect(settings().clothWindy).toBe(80)
    expect(wrapper.get('input[type="range"]').attributes('disabled')).toBeUndefined()
  })

  it('zooms the folds and stretches them tall or wide, only once the cloth is on', async () => {
    const wrapper = mount(BannerClothControls)
    const zoom = () => wrapper.get('[aria-label="Zoom on the folds"]')
    const stretch = () => wrapper.get('[aria-label="Stretch the folds"]')

    expect(zoom().attributes('disabled')).toBeDefined()
    await wrapper.findAll('input[type="checkbox"]')[0].setValue(true)
    await zoom().setValue('200')
    await stretch().setValue('-50')

    expect(settings().clothZoom).toBe(200)
    expect(settings().clothStretch).toBe(-50)
  })

  it('offers three kinds of fold, only once the cloth is on', async () => {
    const wrapper = mount(BannerClothControls)
    const kinds = () => wrapper.findAll('[aria-label="Fold type"] button')

    expect(kinds().map((b) => b.text())).toEqual(['Satin', 'Flutter', 'Diagonal'])
    expect(kinds().every((b) => b.attributes('disabled') !== undefined)).toBe(true)

    await wrapper.findAll('input[type="checkbox"]')[0].setValue(true)
    await kinds()[1].trigger('click')

    expect(settings().clothStyle).toBe('flutter')
    expect(kinds()[1].attributes('aria-pressed')).toBe('true')
  })

  it('lets the folds cross the logo as soon as the cloth is on, so a full-size logo shows them', async () => {
    const wrapper = mount(BannerClothControls)

    await wrapper.findAll('input[type="checkbox"]')[0].setValue(true)

    expect(settings().foldsOverLogo).toBe(true)
  })

  it('lets the folds be kept off the logo', async () => {
    const wrapper = mount(BannerClothControls)
    await wrapper.findAll('input[type="checkbox"]')[0].setValue(true)

    await wrapper.findAll('input[type="checkbox"]').at(-1)?.setValue(false)

    expect(settings().foldsOverLogo).toBe(false)
  })

  it('lets the folds cross the logo when asked', async () => {
    const wrapper = mount(BannerClothControls)
    await wrapper.findAll('input[type="checkbox"]')[0].setValue(true)

    await wrapper.findAll('input[type="checkbox"]').at(-1)?.setValue(true)

    expect(settings().foldsOverLogo).toBe(true)
  })
})

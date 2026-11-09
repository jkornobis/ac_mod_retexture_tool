import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerLayerPlacement from './BannerLayerPlacement.vue'

vi.mock('@/lib/tauri', () => ({}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {
    backdrop: '#ffffff',
    fit: 'contain',
    alignX: 0.5,
    alignY: 0.5,
    scalePercent: 100,
    flagFit: 'cover',
    flagAlignX: 0.5,
    flagAlignY: 0.5,
    flagScalePercent: 100,
  },
  saveBannerSettings: vi.fn(),
}))

import { saveBannerSettings } from '@/lib/bannerLibraryStore'

beforeEach(() => {
  vi.clearAllMocks()
  resetBannerLibrary()
})

const settings = () => useBannerLibrary().settings.value
const settle = () => new Promise((r) => setTimeout(r, 0))

describe('BannerLayerPlacement', () => {
  it('edits the logo with its own fit, position and size', async () => {
    const wrapper = mount(BannerLayerPlacement, { props: { layer: 'logo' } })

    await wrapper.findAll('[aria-label="Fit"] button')[2].trigger('click')
    await wrapper.get('button[aria-label="top left"]').trigger('click')
    await wrapper.get('input[type="range"]').setValue('60')
    await settle()

    expect(settings()).toMatchObject({ fit: 'cover', alignX: 0, alignY: 0, scalePercent: 60 })
    expect(settings().flagFit).toBe('cover')
    expect(settings().flagAlignX).toBe(0.5)
    expect(saveBannerSettings).toHaveBeenCalled()
  })

  it('edits the flag without touching the logo', async () => {
    const wrapper = mount(BannerLayerPlacement, { props: { layer: 'flag' } })

    await wrapper.findAll('[aria-label="Fit"] button')[1].trigger('click')
    await wrapper.get('button[aria-label="bottom right"]').trigger('click')
    await wrapper.get('input[type="range"]').setValue('250')
    await settle()

    expect(settings()).toMatchObject({
      flagFit: 'contain',
      flagAlignX: 1,
      flagAlignY: 1,
      flagScalePercent: 250,
    })
    expect(settings()).toMatchObject({ fit: 'contain', alignX: 0.5, scalePercent: 100 })
  })

  it('lets a flag be zoomed further than a logo', () => {
    const flag = mount(BannerLayerPlacement, { props: { layer: 'flag' } })
    const logo = mount(BannerLayerPlacement, { props: { layer: 'logo' } })

    expect(flag.get('input[type="range"]').attributes('max')).toBe('300')
    expect(logo.get('input[type="range"]').attributes('max')).toBe('200')
  })

  it('marks the current position and says Stretch has none', async () => {
    const wrapper = mount(BannerLayerPlacement, { props: { layer: 'logo' } })

    expect(wrapper.get('button[aria-label="middle centre"]').attributes('aria-pressed')).toBe(
      'true',
    )
    expect(wrapper.text()).not.toContain('no position')

    await wrapper.findAll('[aria-label="Fit"] button')[0].trigger('click')
    await settle()

    expect(wrapper.text()).toContain('Stretch fills the whole texture, so there is no position.')
    expect(wrapper.get('input[type="range"]').attributes('disabled')).toBeDefined()
  })

  it('reports a save failure instead of throwing', async () => {
    vi.mocked(saveBannerSettings).mockRejectedValueOnce(new Error('disk full'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = mount(BannerLayerPlacement, { props: { layer: 'logo' } })

    await wrapper.findAll('[aria-label="Fit"] button')[0].trigger('click')
    await settle()

    expect(log).toHaveBeenCalled()
  })
})

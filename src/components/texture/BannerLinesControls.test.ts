import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerLinesControls from './BannerLinesControls.vue'

vi.mock('@/lib/tauri', () => ({}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {
    backdrop: '#ffffff',
    fit: 'contain',
    lines: 'none',
    linesCount: 48,
    linesShift: 0,
  },
  saveBannerSettings: vi.fn(),
}))

beforeEach(() => resetBannerLibrary())

const settings = () => useBannerLibrary().settings.value

describe('BannerLinesControls', () => {
  it('starts with no lines and shows only the switch', () => {
    const wrapper = mount(BannerLinesControls)

    expect(wrapper.find('[aria-label="Line style"]').exists()).toBe(false)
    expect(wrapper.find('input[type="range"]').exists()).toBe(false)
  })

  it('adds a ribbon when switched on, and removes it again', async () => {
    const wrapper = mount(BannerLinesControls)

    await wrapper.get('input[type="checkbox"]').setValue(true)
    expect(settings().lines).toBe('ribbon')
    expect(wrapper.findAll('[aria-label="Line style"] button').map((b) => b.text())).toEqual([
      'Ribbon',
      'Streams',
      'Crossing',
    ])

    await wrapper.get('input[type="checkbox"]').setValue(false)
    expect(settings().lines).toBe('none')
  })

  it('switches the line style', async () => {
    const wrapper = mount(BannerLinesControls)
    await wrapper.get('input[type="checkbox"]').setValue(true)

    await wrapper.findAll('[aria-label="Line style"] button')[2].trigger('click')

    expect(settings().lines).toBe('crossing')
  })

  it('sets how many lines there are and slides them up or down', async () => {
    const wrapper = mount(BannerLinesControls)
    await wrapper.get('input[type="checkbox"]').setValue(true)

    await wrapper.get('[aria-label="How many lines"]').setValue('90')
    await wrapper.get('[aria-label="Move the lines up or down"]').setValue('-25')

    expect(settings().linesCount).toBe(90)
    expect(settings().linesShift).toBe(-25)
  })
})

import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerPatternControls from './BannerPatternControls.vue'

vi.mock('@/lib/tauri', () => ({}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {
    backdrop: '#ffffff',
    fit: 'contain',
    pattern: 'stripes',
    patternColor: '#000000',
    patternCells: 8,
  },
  saveBannerSettings: vi.fn(),
}))

beforeEach(() => resetBannerLibrary())

const settings = () => useBannerLibrary().settings.value

describe('BannerPatternControls', () => {
  it('offers stripes, diagonal and checker and marks the current one', () => {
    const wrapper = mount(BannerPatternControls)

    expect(wrapper.findAll('[aria-label="Pattern style"] button').map((b) => b.text())).toEqual([
      'Stripes',
      'Diagonal',
      'Checker',
    ])
    expect(wrapper.findAll('button[aria-pressed="true"]').map((b) => b.text())).toEqual(['Stripes'])
  })

  it('switches the pattern', async () => {
    const wrapper = mount(BannerPatternControls)

    await wrapper.findAll('[aria-label="Pattern style"] button')[2].trigger('click')

    expect(settings().pattern).toBe('checker')
  })

  it('sets the two colours', async () => {
    const wrapper = mount(BannerPatternControls)

    await wrapper.get('input[aria-label="First pattern colour"]').setValue('#112233')
    await wrapper.get('input[aria-label="Second pattern colour"]').setValue('#445566')

    expect(settings().backdrop).toBe('#112233')
    expect(settings().patternColor).toBe('#445566')
  })

  it('sets how many bands there are', async () => {
    const wrapper = mount(BannerPatternControls)

    await wrapper.get('input[type="range"]').setValue('20')

    expect(settings().patternCells).toBe(20)
  })
})

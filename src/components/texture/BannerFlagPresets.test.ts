import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerFlagPresets from './BannerFlagPresets.vue'

vi.mock('@/lib/tauri', () => ({ listFlagPresets: vi.fn(), previewReplacementImage: vi.fn() }))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: { backdrop: '#ffffff', fit: 'contain', backgroundPath: null },
  saveBannerSettings: vi.fn(),
}))

import { listFlagPresets, previewReplacementImage } from '@/lib/tauri'

const presets = [
  { name: 'chequered', path: '/flags/chequered.png' },
  { name: 'red-bands', path: '/flags/red-bands.png' },
]

beforeEach(() => {
  vi.clearAllMocks()
  resetBannerLibrary()
  vi.mocked(listFlagPresets).mockResolvedValue(presets)
  vi.mocked(previewReplacementImage).mockImplementation(async (p) => `data:${p}`)
})

describe('BannerFlagPresets', () => {
  it('shows each flag background with its picture', async () => {
    const wrapper = mount(BannerFlagPresets)
    await flushPromises()

    expect(wrapper.findAll('button')).toHaveLength(2)
    expect(wrapper.findAll('img')).toHaveLength(2)
    expect(wrapper.get('button[aria-label="chequered"]').exists()).toBe(true)
  })

  it('uses the clicked image as the background and marks it', async () => {
    const wrapper = mount(BannerFlagPresets)
    await flushPromises()

    await wrapper.get('button[aria-label="red-bands"]').trigger('click')
    await flushPromises()

    expect(useBannerLibrary().settings.value.backgroundPath).toBe('/flags/red-bands.png')
    expect(wrapper.get('button[aria-label="red-bands"]').attributes('aria-pressed')).toBe('true')
  })

  it('shows nothing when the list cannot be read', async () => {
    vi.mocked(listFlagPresets).mockRejectedValue('no folder')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const wrapper = mount(BannerFlagPresets)
    await flushPromises()

    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('keeps the button when one picture cannot be made', async () => {
    vi.mocked(previewReplacementImage).mockImplementation(async (p) => {
      if (p.includes('chequered')) throw new Error('corrupt')
      return `data:${p}`
    })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const wrapper = mount(BannerFlagPresets)
    await flushPromises()

    expect(wrapper.findAll('button')).toHaveLength(2)
    expect(wrapper.findAll('img')).toHaveLength(1)
  })
})

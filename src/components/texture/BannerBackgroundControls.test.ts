import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerBackgroundControls from './BannerBackgroundControls.vue'

vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }))
vi.mock('@/lib/tauri', () => ({
  listFlagPresets: vi.fn().mockResolvedValue([]),
  previewReplacementImage: vi.fn(),
}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: { backdrop: '#ffffff', fit: 'contain', backgroundPath: null },
  saveBannerSettings: vi.fn(),
}))

import { open } from '@tauri-apps/plugin-dialog'

beforeEach(() => {
  vi.clearAllMocks()
  resetBannerLibrary()
})

describe('BannerBackgroundControls', () => {
  it('offers to choose an image when there is none', () => {
    const wrapper = mount(BannerBackgroundControls)

    expect(wrapper.text()).toContain('Choose a flag or texture')
    expect(wrapper.text()).not.toContain('Remove')
  })

  it('keeps the chosen image and shows its name', async () => {
    vi.mocked(open).mockResolvedValue('C:\flags\japan.png')
    const wrapper = mount(BannerBackgroundControls)

    await wrapper.get('button').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('japan.png'))

    expect(useBannerLibrary().settings.value.backgroundPath).toBe('C:\flags\japan.png')
  })

  it('changes nothing when the dialog is cancelled', async () => {
    vi.mocked(open).mockResolvedValue(null)
    const wrapper = mount(BannerBackgroundControls)

    await wrapper.get('button').trigger('click')
    await new Promise((r) => setTimeout(r, 0))

    expect(useBannerLibrary().settings.value.backgroundPath).toBeNull()
  })

  it('goes back to the plain colour when the image is removed', async () => {
    await useBannerLibrary().updateSettings({ backgroundPath: '/x/flag.png' })
    const wrapper = mount(BannerBackgroundControls)

    await wrapper.findAll('button')[1].trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).not.toContain('flag.png'))

    expect(useBannerLibrary().settings.value.backgroundPath).toBeNull()
  })
})

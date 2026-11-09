import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import { resetBannerLooks, useBannerLooks } from '@/composables/useBannerLooks'
import { LOOKS } from '@/lib/bannerLooks'
import BannerLooks from './BannerLooks.vue'

vi.mock('@/lib/tauri', () => ({}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: { backdrop: '#ffffff', fit: 'stretch', lines: 'none' },
  saveBannerSettings: vi.fn(),
  loadSavedLooks: vi.fn(async () => []),
  saveSavedLooks: vi.fn(),
}))

import { saveSavedLooks } from '@/lib/bannerLibraryStore'

beforeEach(() => {
  vi.clearAllMocks()
  resetBannerLibrary()
  resetBannerLooks()
})

const settings = () => useBannerLibrary().settings.value

describe('BannerLooks', () => {
  it('offers every starting look and marks the one in use', async () => {
    const wrapper = mount(BannerLooks)
    const chips = wrapper.findAll('[aria-label="Looks"] button')

    expect(chips.map((b) => b.text())).toEqual(LOOKS.map((l) => l.name))

    await chips[2].trigger('click')
    await flushPromises()

    expect(chips[2].attributes('aria-pressed')).toBe('true')
    expect(settings()).toMatchObject({ backdrop: '#0b1530', lines: 'streams', logoColor: 'white' })
  })

  it('changes the style of a banner and never its logo or flag', async () => {
    await useBannerLibrary().updateSettings({ fit: 'cover', backgroundPath: '/flags/a.png' })
    const wrapper = mount(BannerLooks)

    await wrapper.findAll('[aria-label="Looks"] button')[3].trigger('click')
    await flushPromises()

    expect(settings()).toMatchObject({ fit: 'cover', backgroundPath: '/flags/a.png' })
    expect(settings().pattern).toBe('checker')
  })

  it('tries another look, never the same one twice running', async () => {
    const looks = useBannerLooks()
    await looks.apply(LOOKS[0])

    await looks.shuffle(() => 0)

    expect(looks.lastLookId.value).toBe(LOOKS[1].id)
  })

  it('keeps the current look, shows it as a chip and can forget it', async () => {
    await useBannerLibrary().updateSettings({ backdrop: '#123456', lines: 'ribbon' })
    const wrapper = mount(BannerLooks)

    await wrapper.findAll('section > div button')[1].trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('My look 1')
    expect(saveSavedLooks).toHaveBeenCalledTimes(1)
    const kept = useBannerLooks().saved.value[0]
    expect(kept.settings).toMatchObject({ backdrop: '#123456', lines: 'ribbon' })
    expect(kept.settings).not.toHaveProperty('fit')

    await wrapper.get('button[aria-label="Forget My look 1"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).not.toContain('My look 1')
  })
})

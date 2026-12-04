import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { resetAppView, useAppView } from '@/composables/useAppView'
import { resetBannerLibrary } from '@/composables/useBannerLibrary'

vi.mock('@/views/StudioView.vue', () => ({
  default: { name: 'StudioView', template: '<div class="studio-stub" />' },
}))
vi.mock('@/lib/tauri', () => ({
  scanBannerLibrary: vi.fn(async () => [
    { id: 'acme', name: 'acme', path: '/lib/acme.png', width: 2048, height: 256, modified: 10 },
    { id: 'zenith', name: 'zenith', path: '/lib/zenith.png', width: 512, height: 128, modified: 20 },
  ]),
  defaultBannerFolder: vi.fn(async () => null),
  loadBannerRecipe: vi.fn(async () => JSON.stringify({ fit: 'cover' })),
  previewReplacementImage: vi.fn(async (p: string) => `data:${p}`),
}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {},
  loadBannerFolder: vi.fn(async () => '/lib'),
  saveBannerFolder: vi.fn(),
  loadBannerSettings: vi.fn(async () => ({})),
  saveBannerSettings: vi.fn(async () => undefined),
}))

import BannerLibraryView from './BannerLibraryView.vue'

async function mountLibrary() {
  const wrapper = mount(BannerLibraryView)
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0))
  await nextTick()
  return wrapper
}

beforeEach(() => {
  resetBannerLibrary()
  resetAppView()
})

describe('BannerLibraryView', () => {
  it('points out the banner just saved in the Studio, even after a filter', async () => {
    const wrapper = await mountLibrary()
    await wrapper.find('input[type="search"]').setValue('acme')

    useAppView().finishSave('/lib/zenith.png')
    await nextTick()
    await nextTick()

    expect(wrapper.findAll('.library-card')).toHaveLength(2)
    expect(wrapper.get('.library-new-card').text()).toContain('zenith')
    expect(wrapper.get('.library-new-card').text()).toContain('Just saved')
  })

  it('opens on a grid of every banner in the library, with its picture and size', async () => {
    const wrapper = await mountLibrary()

    const cards = wrapper.findAll('.library-card')
    expect(cards.map((c) => c.text())).toEqual(['acme2048×256', 'zenith512×128'])
    expect(cards[0].find('img').attributes('src')).toBe('data:/lib/acme.png')
    expect(wrapper.text()).toContain('2 banners')
    expect(wrapper.find('.studio-stub').exists()).toBe(false)
  })

  it('filters the grid by name and says when nothing matches', async () => {
    const wrapper = await mountLibrary()

    await wrapper.find('input[type="search"]').setValue('zen')
    expect(wrapper.findAll('.library-card')).toHaveLength(1)
    expect(wrapper.text()).toContain('1 of 2 banners')

    await wrapper.find('input[type="search"]').setValue('nothing')
    expect(wrapper.text()).toContain('No banner has that name')
  })

  it('sorts by newest and by size', async () => {
    const wrapper = await mountLibrary()

    await wrapper.find('.library-sort').setValue('newest')
    expect(wrapper.findAll('.library-card').map((c) => c.text())[0]).toContain('zenith')

    await wrapper.find('.library-sort').setValue('size')
    expect(wrapper.findAll('.library-card').map((c) => c.text())[0]).toContain('acme')
  })

  it('opens a banner in a detail sheet and makes a variant in the Studio', async () => {
    const wrapper = await mountLibrary()

    await wrapper.findAll('.library-open')[0].trigger('click')
    for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0))
    const note = document.body.querySelector('.library-sheet-note')?.textContent ?? ''
    expect(note).toContain("this banner's design")

    document.body.querySelector<HTMLButtonElement>('.library-variant')?.click()
    for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0))

    expect(useAppView().libraryPage.value).toBe('studio')
    wrapper.unmount()
  })

  it('opens the Studio inside the library for a new banner, and comes back', async () => {
    const wrapper = await mountLibrary()

    await wrapper.find('.library-new').trigger('click')
    await new Promise((r) => setTimeout(r, 0))
    expect(wrapper.find('.studio-stub').exists()).toBe(true)
    expect(useAppView().libraryPage.value).toBe('studio')

    await wrapper.find('.library-back').trigger('click')
    expect(wrapper.findAll('.library-card')).toHaveLength(2)
  })
})

import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import BannerThemeControls from './BannerThemeControls.vue'

vi.mock('@/lib/tauri', () => ({
  scanBannerLibrary: vi.fn(),
  renderBanner: vi.fn(),
  previewReplacementImage: vi.fn(),
  listFlagPresets: vi.fn(async () => []),
}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {
    backdrop: '#ffffff',
    fit: 'stretch',
    theme: 'colour',
    backgroundPath: null,
  },
  loadBannerFolder: vi.fn(),
  saveBannerFolder: vi.fn(),
  loadBannerSettings: vi.fn(),
  saveBannerSettings: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  resetBannerLibrary()
})

async function settle() {
  await new Promise((r) => setTimeout(r, 0))
}

const settings = () => useBannerLibrary().settings.value

describe('BannerThemeControls', () => {
  it('starts on the colour tab, and says what is in use', () => {
    const wrapper = mount(BannerThemeControls)

    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('Colour')
    expect(wrapper.text()).toContain('Using one plain colour.')
  })

  it('offers white and black in one click', async () => {
    const wrapper = mount(BannerThemeControls)

    await wrapper.get('button[aria-label="Black"]').trigger('click')
    await settle()

    expect(settings().backdrop).toBe('#000000')
    expect(wrapper.get('button[aria-label="Black"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('button[aria-label="White"]').attributes('aria-pressed')).toBe('false')
  })

  it('accepts any colour from the colour picker', async () => {
    const wrapper = mount(BannerThemeControls)

    await wrapper.get('input[type="color"]').setValue('#336699')
    await settle()

    expect(settings().backdrop).toBe('#336699')
  })

  it('offers colour and pattern only, the flag having a step of its own', () => {
    const wrapper = mount(BannerThemeControls)

    expect(wrapper.findAll('[role="tab"]').map((t) => t.text())).toEqual(['Colour', 'Pattern'])
  })

  it('switches to the pattern tab and back, keeping both choices', async () => {
    const wrapper = mount(BannerThemeControls)
    await useBannerLibrary().updateSettings({ backdrop: '#336699' })

    await wrapper.findAll('[role="tab"]')[1].trigger('click')
    await settle()
    expect(settings().theme).toBe('pattern')

    await wrapper.findAll('[role="tab"]')[0].trigger('click')
    await settle()

    expect(settings().theme).toBe('colour')
    expect(settings().backdrop).toBe('#336699')
  })

  it('has a pattern tab with its own controls', async () => {
    const wrapper = mount(BannerThemeControls)

    await wrapper.findAll('[role="tab"]')[1].trigger('click')
    await settle()

    expect(settings().theme).toBe('pattern')
    expect(wrapper.text()).toContain('Using a pattern of two colours.')
    expect(wrapper.find('[aria-label="Pattern"]').exists()).toBe(true)
    expect(wrapper.find('button[aria-label="Black"]').exists()).toBe(false)
  })

  it('picking a colour while on the pattern tab goes back to the colour', async () => {
    const wrapper = mount(BannerThemeControls)
    await useBannerLibrary().updateSettings({ theme: 'pattern' })
    await wrapper.vm.$nextTick()
    await wrapper.findAll('[role="tab"]')[0].trigger('click')
    await settle()

    await wrapper.get('button[aria-label="Black"]').trigger('click')
    await settle()

    expect(settings().theme).toBe('colour')
  })
})

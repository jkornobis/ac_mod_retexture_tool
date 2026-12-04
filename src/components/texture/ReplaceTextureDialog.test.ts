import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { resetBannerLibrary } from '@/composables/useBannerLibrary'
import type { Texture } from '@/types/index'
import ReplaceTextureDialog from './ReplaceTextureDialog.vue'

vi.mock('@/lib/tauri', () => ({
  scanBannerLibrary: vi.fn(async () => [
    { id: 'acme', name: 'acme', path: 'D:\\lib\\acme.png', width: 512, height: 128 },
    { id: 'zenith', name: 'zenith', path: 'D:\\lib\\zenith.png', width: 100, height: 100 },
  ]),
  renderBanner: vi.fn(async () => ({ path: '/out/r.png', width: 512, height: 128 })),
  keepBannerRender: vi.fn(async () => '/kept/r.png'),
  previewReplacementImage: vi.fn(async (p: string) => `data:${p}`),
  detectTextureBoards: vi.fn(async () => []),
  clearBannerPreviews: vi.fn(async () => undefined),
  coverSponsor: vi.fn(),
  saveBannerToLibrary: vi.fn(),
}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {
    backdrop: '#ffffff',
    fit: 'stretch',
    keepStockTransparency: true,
    scalePercent: 100,
    clothOn: false,
  },
  loadBannerFolder: vi.fn(async () => 'D:\\lib'),
  saveBannerFolder: vi.fn(),
  // What the Studio was last left with: none of it may reach a banner used as it is.
  loadBannerSettings: vi.fn(async () => ({
    backdrop: '#ff0000',
    fit: 'cover',
    clothOn: true,
    clothWindy: 80,
    backgroundPath: '/flags/old.png',
  })),
  saveBannerSettings: vi.fn(async () => undefined),
  loadTextureCuts: vi.fn(async () => undefined),
  saveTextureCuts: vi.fn(async () => undefined),
  bumpUsage: vi.fn(async () => undefined),
}))

import { detectTextureBoards, keepBannerRender, renderBanner } from '@/lib/tauri'

const texture = {
  id: 't1',
  name: 'board.dds',
  path: '/mods/track/track.kn5',
  source: 'kn5',
  category: 'props',
  width: 512,
  height: 128,
  previewUrl: 'data:stock',
} as Texture

async function flush() {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0))
  await nextTick()
}

const wrappers: VueWrapper[] = []

async function mountDialog(textures: Texture[] = [texture], startPath?: string) {
  const wrapper = mount(ReplaceTextureDialog, {
    props: { isOpen: false, textures, modPath: '/mods/track', startPath },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await wrapper.setProps({ isOpen: true })
  await flush()
  return wrapper
}

const all = <T extends HTMLElement>(selector: string) => [
  ...document.body.querySelectorAll<T>(selector),
]
const tab = (label: string) =>
  all<HTMLButtonElement>('.replace-tab').find((b) => b.textContent?.trim() === label)
const lastRender = () => vi.mocked(renderBanner).mock.lastCall?.[0]

beforeEach(() => {
  resetBannerLibrary()
  vi.clearAllMocks()
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  document.body.innerHTML = ''
})

describe('ReplaceTextureDialog', () => {
  it('opens on the whole texture, with the three places the banner can go', async () => {
    await mountDialog()

    expect(all('.replace-tab').map((b) => b.textContent?.trim())).toEqual([
      'Whole texture',
      'A part of it',
      'My own box',
    ])
    expect(tab('Whole texture')?.getAttribute('aria-selected')).toBe('true')
    expect(tab('A part of it')?.disabled).toBe(true)
    expect(document.body.textContent).toContain('acme')
  })

  it('uses a banner as it was made, whatever the Studio was left with', async () => {
    await mountDialog()

    expect(lastRender()).toMatchObject({
      bannerPath: 'D:\\lib\\acme.png',
      fit: 'stretch',
      backdrop: '#ffffff',
      clothWindy: undefined,
      backgroundPath: undefined,
    })
  })

  it('redraws when the fit changes, then hands the result over and closes', async () => {
    const wrapper = await mountDialog()

    all<HTMLButtonElement>('.replace-fit')[1].click()
    await flush()
    expect(lastRender()?.fit).toBe('contain')
    all<HTMLButtonElement>('.replace-apply')[0].click()
    await flush()

    expect(wrapper.emitted('apply')?.[0]?.[0]).toMatchObject([{ sourcePath: '/kept/r.png' }])
    expect(wrapper.emitted('update:isOpen')?.at(-1)).toEqual([false])
  })

  it('starts on the banner just made in the Studio, however its path is written', async () => {
    await mountDialog([texture], 'D:/lib/zenith.png')

    expect(lastRender()?.bannerPath).toBe('D:\\lib\\zenith.png')
  })

  it('offers covering for one texture only, and not for a preview picture', async () => {
    await mountDialog([texture, { ...texture, id: 't2' }])
    expect(tab('My own box')?.disabled).toBe(true)
    expect(document.body.textContent).toContain('Use on 2 textures')

    wrappers.pop()?.unmount()
    await mountDialog([{ ...texture, category: 'preview' }])
    expect(tab('My own box')?.disabled).toBe(true)
  })

  it('shows the cover screen under its tab and keeps it when looking elsewhere', async () => {
    await mountDialog()

    tab('My own box')?.click()
    await flush()
    expect(all('.cover-stage')).toHaveLength(1)
    tab('Whole texture')?.click()
    await flush()
    expect(all('.cover-stage')).toHaveLength(1)
  })

  it('sends a new banner to the Studio for this texture', async () => {
    const wrapper = await mountDialog()

    all<HTMLButtonElement>('.replace-create')[0].click()

    expect(wrapper.emitted('create')?.[0]).toEqual([texture])
  })
})

describe('ReplaceTextureDialog on a sheet with several parts', () => {
  const top = { x: 0, y: 0, width: 512, height: 64, plain: false, cutout: false }
  const bottom = { x: 0, y: 64, width: 512, height: 64, plain: false, cutout: false }
  const banner = (name: string) =>
    all<HTMLElement>('[aria-label="Banners"] button').find((o) => o.textContent?.includes(name))
  const click = async (element: HTMLElement | undefined) => {
    element?.click()
    await flush()
  }
  const button = (selector: string) => all<HTMLButtonElement>(selector)[0]

  beforeEach(() => {
    vi.mocked(detectTextureBoards).mockResolvedValue([top, bottom])
    let kept = 0
    vi.mocked(keepBannerRender).mockImplementation(async () => `/kept/${++kept}.png`)
  })

  it('goes to the parts by itself when a sheet is found, and can still take the whole texture', async () => {
    await mountDialog()
    expect(tab('A part of it')?.getAttribute('aria-selected')).toBe('true')

    tab('Whole texture')?.click()
    await flush()

    expect(tab('Whole texture')?.getAttribute('aria-selected')).toBe('true')
    expect(lastRender()?.region).toBeUndefined()
    expect(button('.replace-apply').disabled).toBe(false)
  })

  it('puts nothing on a part until a banner is picked, and a second click takes it off', async () => {
    await mountDialog()
    expect(renderBanner).not.toHaveBeenCalled()
    expect(button('.replace-apply').disabled).toBe(true)

    await click(banner('acme'))
    expect(lastRender()?.region).toMatchObject({ y: 0 })
    expect(button('.replace-apply').disabled).toBe(false)

    await click(banner('acme'))
    expect(button('.replace-apply').disabled).toBe(true)
  })

  it('keeps one part, leaves the next, and applies only what was kept', async () => {
    const wrapper = await mountDialog()
    await click(banner('acme'))
    await click(button('.parts-keep'))
    expect(all('.parts-empty')).toHaveLength(1)

    await click(button('.parts-leave'))
    expect(button('.replace-apply').textContent).toContain('Use the kept parts')
    await click(button('.replace-apply'))

    expect(wrapper.emitted('apply')?.[0]?.[0]).toMatchObject([{ sourcePath: '/kept/1.png' }])
  })

  it('takes a kept banner off a part by leaving it, redrawing only the others', async () => {
    await mountDialog()
    await click(banner('acme'))
    await click(button('.parts-keep'))
    await click(banner('zenith'))
    await click(button('.parts-keep'))
    await click(all<HTMLElement>('.parts-step')[0])
    vi.mocked(renderBanner).mockClear()

    await click(button('.parts-leave'))

    expect(vi.mocked(renderBanner).mock.calls[0][0]).toMatchObject({
      bannerPath: 'D:\\lib\\zenith.png',
      region: { y: 64 },
      basePath: undefined,
    })
    expect(all('.parts-step').map((s) => s.textContent?.trim())).toEqual(['1', '✓'])
  })
})

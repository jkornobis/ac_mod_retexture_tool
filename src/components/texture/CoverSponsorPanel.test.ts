import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { resetBannerLibrary } from '@/composables/useBannerLibrary'
import type { Texture } from '@/types/index'
import CoverSponsorPanel from './CoverSponsorPanel.vue'

vi.mock('@/lib/tauri', () => ({
  coverSponsor: vi.fn(async () => ({
    path: '/out/cover.png',
    width: 512,
    height: 128,
    colors: ['#8c1e29'],
  })),
  keepBannerRender: vi.fn(async () => '/kept/cover.png'),
  previewReplacementImage: vi.fn(async (p: string) => `data:${p}`),
  scanBannerLibrary: vi.fn(async () => [
    { id: 'acme', name: 'acme', path: '/lib/acme.png', width: 400, height: 100 },
  ]),
  renderBanner: vi.fn(),
  detectTextureBoards: vi.fn(),
  clearBannerPreviews: vi.fn(),
  saveBannerToLibrary: vi.fn(),
}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {},
  loadBannerFolder: vi.fn(async () => '/lib'),
  saveBannerFolder: vi.fn(),
  loadBannerSettings: vi.fn(async () => ({})),
  saveBannerSettings: vi.fn(),
  loadSavedLooks: vi.fn(async () => []),
  saveSavedLooks: vi.fn(),
}))

import { coverSponsor } from '@/lib/tauri'

const texture = {
  id: 't1',
  name: 'wall.dds',
  path: '/mods/track/track.kn5',
  source: 'kn5',
  category: 'props',
  width: 512,
  height: 128,
  previewUrl: 'data:stock',
} as Texture

async function flush() {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0))
  await nextTick()
}

const wrappers: VueWrapper[] = []

async function mountDialog() {
  const wrapper = mount(CoverSponsorPanel, {
    props: { texture, modPath: '/mods/track' },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await flush()
  return wrapper
}

const find = <T extends HTMLElement>(selector: string) => document.body.querySelector<T>(selector)

/** The picture on top in the preview: the drawn cover once there is one, else the stock texture. */
const lastPicture = () => [...document.body.querySelectorAll('.cover-preview img')].pop()?.getAttribute('src')

function pointer(type: string, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
  find('.cover-stage')?.dispatchEvent(event)
}

async function dragBox() {
  const stage = find('.cover-stage') as HTMLElement
  stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 512, height: 128 }) as DOMRect
  pointer('pointerdown', 10, 10)
  pointer('pointermove', 200, 90)
  pointer('pointerup', 200, 90)
  await flush()
}

beforeEach(() => {
  resetBannerLibrary()
  vi.clearAllMocks()
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  document.body.innerHTML = ''
})

describe('CoverSponsorPanel', () => {
  it('opens on the stock picture and cannot be used before a box is drawn', async () => {
    await mountDialog()

    expect(document.body.textContent).toContain('Click a sign on the picture, or drag a box')
    expect(lastPicture()).toBe('data:stock')
    expect(find<HTMLButtonElement>('.cover-apply')?.disabled).toBe(true)
  })

  it('draws the cover, offers the logos, and hands the result over', async () => {
    const wrapper = await mountDialog()

    await dragBox()

    expect(lastPicture()).toBe('data:/out/cover.png')
    expect(find<HTMLInputElement>('.cover-colour')?.value).toBe('#8c1e29')
    const logo = [...document.body.querySelectorAll<HTMLButtonElement>('.cover-logo')].find((b) =>
      b.textContent?.includes('acme'),
    )
    logo?.click()
    await flush()
    expect(vi.mocked(coverSponsor).mock.lastCall?.[0].patches[0].logoPath).toBe('/lib/acme.png')

    find<HTMLButtonElement>('.cover-apply')?.click()
    await flush()

    expect(wrapper.emitted('apply')?.[0]?.[0]).toMatchObject([{ sourcePath: '/kept/cover.png' }])
  })

  it('goes back to the stock picture when the last cover is removed', async () => {
    await mountDialog()
    await dragBox()

    find<HTMLButtonElement>('.cover-remove')?.click()
    await flush()

    expect(lastPicture()).toBe('data:stock')
    expect(find<HTMLButtonElement>('.cover-apply')?.disabled).toBe(true)
  })
})

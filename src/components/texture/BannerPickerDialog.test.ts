import { open as openFolderDialog } from '@tauri-apps/plugin-dialog'
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { resetBannerLibrary, useBannerLibrary } from '@/composables/useBannerLibrary'
import { loadBannerSettings } from '@/lib/bannerLibraryStore'
import type { BannerEntry, Texture } from '@/types/index'
import BannerPickerDialog from './BannerPickerDialog.vue'

vi.mock('@/lib/tauri', () => ({
  scanBannerLibrary: vi.fn(),
  renderBanner: vi.fn(),
  keepBannerRender: vi.fn(),
  saveBannerToLibrary: vi.fn(),
  saveBannerRecipe: vi.fn(async () => undefined),
  listFlagPresets: vi.fn(async () => []),
  clearBannerPreviews: vi.fn(),
  detectTextureBoards: vi.fn(async () => []),
  previewReplacementImage: vi.fn(async (p: string) => `data:${p}`),
}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: {
    backdrop: '#ffffff',
    fit: 'stretch',
    keepStockTransparency: true,
    scalePercent: 100,
  },
  loadBannerFolder: vi.fn(async () => '/lib'),
  saveBannerFolder: vi.fn(),
  loadBannerSettings: vi.fn(async () => ({
    backdrop: '#ffffff',
    fit: 'stretch',
    keepStockTransparency: true,
    scalePercent: 100,
    advanced: true,
  })),
  saveBannerSettings: vi.fn(),
  loadSavedLooks: vi.fn(async () => []),
  saveSavedLooks: vi.fn(),
}))

import {
  clearBannerPreviews,
  detectTextureBoards,
  keepBannerRender,
  previewReplacementImage,
  renderBanner,
  saveBannerToLibrary,
  scanBannerLibrary,
} from '@/lib/tauri'

const wide: BannerEntry = {
  id: 'wide',
  name: 'wide',
  path: '/lib/wide.png',
  width: 400,
  height: 100,
}
const square: BannerEntry = { id: 'sq', name: 'sq', path: '/lib/sq.png', width: 100, height: 100 }
const texture = {
  id: 't1',
  name: 'board.dds',
  path: '/mods/track/track.kn5',
  source: 'kn5',
  category: 'props',
  width: 512,
  height: 128,
} as Texture
const second = { ...texture, id: 't2', name: 'other.dds', width: 256, height: 64 } as Texture

async function flush() {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0))
  await nextTick()
}

type PickerVm = {
  ranked: BannerEntry[]
  selected?: BannerEntry
  folder?: string
  applyError?: string
  handleChooseFolder: () => Promise<void>
  handleApply: () => Promise<void>
  handleSave: () => Promise<void>
  savedNotice?: string
  openStep?: string | undefined
  showHint: boolean
  closeHint: () => void
  hasParts: boolean
  advanced: boolean
  toggleAdvanced: () => void
  resetHidden: () => void
  partSummary: string
  pickPart: (region?: { x: number; y: number; width: number; height: number }) => void
}

const wrappers: VueWrapper[] = []

async function mountPicker(textures: Texture[] = [texture]) {
  const wrapper = mount(BannerPickerDialog, {
    attachTo: document.body,
    props: { modPath: '/mods/track', textures },
  })
  wrappers.push(wrapper)
  await flush()
  return { wrapper, vm: wrapper.vm as unknown as PickerVm }
}

function clickBanner(name: string) {
  const card = [...document.body.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find(
    (b) => b.textContent?.includes(name) && b.querySelector('img') !== null,
  )
  card?.click()
}

beforeEach(() => {
  resetBannerLibrary()
  vi.mocked(detectTextureBoards).mockResolvedValue([])
  vi.mocked(scanBannerLibrary).mockResolvedValue([square, wide])
  vi.mocked(renderBanner).mockImplementation(async (r) => ({
    path: `/out/${r.textureName}.png`,
    width: r.width,
    height: r.height,
  }))
  vi.mocked(keepBannerRender).mockImplementation(async (p) => p.replace('/out/', '/kept/'))
  vi.mocked(clearBannerPreviews).mockResolvedValue(undefined)
  vi.mocked(saveBannerToLibrary).mockResolvedValue({ path: '/lib/saved.png', folder: '/lib' })
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

describe('BannerPickerDialog', () => {
  it('loads the saved library when it opens and lists the closest shape first', async () => {
    const { vm } = await mountPicker()

    expect(vm.ranked.map((b) => b.id)).toEqual(['wide', 'sq'])
  })

  it('shows what each banner costs on this texture', async () => {
    const { vm } = await mountPicker()
    vm.openStep = 'logo'
    await flush()

    expect(document.body.textContent).toContain('exact fit')
    expect(document.body.textContent).toContain('300% stretch')
  })

  it('previews the closest banner at once, so the preview is never empty', async () => {
    const { vm } = await mountPicker()

    expect(vm.selected?.id).toBe('wide')
    expect(renderBanner).toHaveBeenCalledWith(
      expect.objectContaining({ bannerPath: '/lib/wide.png' }),
    )
    expect(document.body.textContent).toContain('New, at 512×128')
  })

  it('says how to add a logo when the library is empty', async () => {
    vi.mocked(scanBannerLibrary).mockResolvedValue([])

    const { vm } = await mountPicker()

    expect(vm.selected).toBeUndefined()
    expect(document.body.textContent).toContain('Add a logo folder to see your banner here.')
    expect(renderBanner).not.toHaveBeenCalled()
  })

  it('previews a clicked banner on the texture without applying it', async () => {
    const { wrapper } = await mountPicker()

    clickBanner('wide')
    await flush()

    expect(renderBanner).toHaveBeenCalledWith(
      expect.objectContaining({ bannerPath: '/lib/wide.png' }),
    )
    expect(document.body.textContent).toContain('New, at 512×128')
    expect(wrapper.emitted('apply')).toBeUndefined()
  })

  it('shows the first-run message until a folder is chosen', async () => {
    const { loadBannerFolder } = await import('@/lib/bannerLibraryStore')
    vi.mocked(loadBannerFolder).mockResolvedValueOnce(undefined)

    await mountPicker()

    expect(document.body.textContent).toContain('Choose the folder that holds your banner images')
  })

  it('keeps a rendered banner in the library and says where', async () => {
    const { vm } = await mountPicker()

    await vm.handleSave()

    expect(saveBannerToLibrary).toHaveBeenCalledWith('/out/board.dds.png', '/lib')
    expect(vm.savedNotice).toBe('Saved to your library: /lib/saved.png')
  })

  it('shows the error when the banner cannot be saved', async () => {
    const { vm } = await mountPicker()
    vi.mocked(saveBannerToLibrary).mockRejectedValueOnce('disk full')

    await vm.handleSave()

    expect(vm.applyError).toBe('disk full')
  })

  it('saves nothing before a banner is rendered', async () => {
    vi.mocked(scanBannerLibrary).mockResolvedValue([])
    const { vm } = await mountPicker()

    await vm.handleSave()

    expect(saveBannerToLibrary).not.toHaveBeenCalled()
  })

  it('shows one hint until it is dismissed', async () => {
    const { vm } = await mountPicker()
    expect(vm.showHint).toBe(true)

    vm.closeHint()
    await flush()

    expect(vm.showHint).toBe(false)
  })

  it('lays the banner out as a recipe, bottom layer first, each layer with its own place', async () => {
    await mountPicker()

    const steps = [...document.body.querySelectorAll('button[aria-expanded]')].map(
      (b) => b.textContent?.trim() ?? '',
    )

    const order = ['Background', 'Flag', 'Logo', 'Fabric', 'Options']
    expect(steps).toHaveLength(order.length)
    order.forEach((title, i) => expect(steps[i].startsWith(title)).toBe(true))
  })

  it('marks a step that was changed and puts it back with Reset this step', async () => {
    await mountPicker()
    expect(document.body.querySelector('[data-changed]')).toBeNull()

    await useBannerLibrary().updateSettings({ backdrop: '#123456' })
    await flush()
    expect(document.body.querySelector('[data-changed]')).not.toBeNull()

    const reset = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Reset this step'),
    )
    reset?.click()
    await flush()

    expect(useBannerLibrary().settings.value.backdrop).toBe('#ffffff')
    expect(document.body.querySelector('[data-changed]')).toBeNull()
  })

  it('offers starting looks above the steps', async () => {
    await mountPicker()

    expect(document.body.textContent).toContain('Start from a look')
    expect(document.body.textContent).toContain('Try another look')
  })

  it('starts with the logo used last, not only the closest shape', async () => {
    const { loadBannerSettings } = await import('@/lib/bannerLibraryStore')
    vi.mocked(loadBannerSettings).mockResolvedValueOnce({
      backdrop: '#ffffff',
      fit: 'stretch',
      keepStockTransparency: true,
      lastLogoId: 'sq',
    } as Awaited<ReturnType<typeof loadBannerSettings>>)

    const { vm } = await mountPicker()

    expect(vm.selected?.id).toBe('sq')
  })

  it('remembers a logo that is picked, and undoes a change with Ctrl+Z', async () => {
    const { vm } = await mountPicker()
    clickBanner('sq')
    await flush()
    expect(useBannerLibrary().settings.value.lastLogoId).toBe('sq')

    await useBannerLibrary().updateSettings({ backdrop: '#123456' })
    document.body
      .querySelector('.banner-dialog')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))
    await flush()

    expect(useBannerLibrary().settings.value.backdrop).toBe('#ffffff')
    expect(vm.canUndo).toBeDefined()
  })

  it('switches library when a new folder is chosen', async () => {
    vi.mocked(openFolderDialog).mockResolvedValueOnce('/other')
    const { vm } = await mountPicker()

    await vm.handleChooseFolder()

    expect(scanBannerLibrary).toHaveBeenLastCalledWith('/other')
    expect(vm.folder).toBe('/other')
  })

  it('does nothing when the folder dialog is cancelled', async () => {
    vi.mocked(openFolderDialog).mockResolvedValueOnce(null)
    const { vm } = await mountPicker()
    vi.mocked(scanBannerLibrary).mockClear()

    await vm.handleChooseFolder()

    expect(scanBannerLibrary).not.toHaveBeenCalled()
  })

  it('still lists banners when previews are slow to arrive', async () => {
    vi.mocked(previewReplacementImage).mockImplementation(() => new Promise(() => {}))

    const { vm } = await mountPicker()

    expect(vm.ranked).toHaveLength(2)
  })

  describe('the Studio', () => {
    const blank = {
      ...texture,
      id: 'studio',
      name: 'a new banner',
      category: 'preview',
      width: 2048,
      height: 256,
    } as Texture

    it('is a place to make banners for the library, with every control and no texture to apply to', async () => {
      const { vm } = await mountPicker([blank])

      expect(document.body.textContent).toContain('Banner Studio')
      expect(document.body.textContent).toContain('Save to library')
      expect(document.body.textContent).not.toContain('Use this banner')
      expect(document.body.textContent).not.toContain('Quick: a look')
    })

    it('offers sizes to design at and asks for the one picked', async () => {
      const { wrapper } = await mountPicker([blank])

      const small = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
        b.textContent?.includes('Small 512×128'),
      )
      small?.click()

      expect(wrapper.emitted('resize')).toEqual([[{ width: 512, height: 128 }]])
    })

    it('can live on a page of its own: no dialog, nothing to cancel, every control showing', async () => {
      const wrapper = mount(BannerPickerDialog, {
        attachTo: document.body,
        props: { modPath: '', textures: [blank] },
      })
      wrappers.push(wrapper)
      await flush()

      expect(wrapper.find('h2').text()).toBe('Banner Studio')
      expect(document.body.querySelector('[role="dialog"]')).toBeNull()
      expect(wrapper.text()).toContain('Save to library')
      expect(wrapper.text()).not.toContain('Cancel')
      expect(scanBannerLibrary).toHaveBeenCalled()
    })

  })
})

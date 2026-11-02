import { open as openFolderDialog } from '@tauri-apps/plugin-dialog'
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { resetBannerLibrary } from '@/composables/useBannerLibrary'
import type { BannerEntry, Texture } from '@/types/index'
import BannerPickerDialog from './BannerPickerDialog.vue'

vi.mock('@/lib/tauri', () => ({
  scanBannerLibrary: vi.fn(),
  renderBanner: vi.fn(),
  keepBannerRender: vi.fn(),
  clearBannerPreviews: vi.fn(),
  previewReplacementImage: vi.fn(async (p: string) => `data:${p}`),
}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: { backdrop: '#ffffff', fit: 'stretch', keepStockTransparency: true },
  loadBannerFolder: vi.fn(async () => '/lib'),
  saveBannerFolder: vi.fn(),
  loadBannerSettings: vi.fn(async () => ({
    backdrop: '#ffffff',
    fit: 'stretch',
    keepStockTransparency: true,
  })),
  saveBannerSettings: vi.fn(),
}))

import {
  clearBannerPreviews,
  keepBannerRender,
  previewReplacementImage,
  renderBanner,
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
}

const wrappers: VueWrapper[] = []

async function mountPicker(textures: Texture[] = [texture]) {
  const wrapper = mount(BannerPickerDialog, {
    props: { isOpen: false, modPath: '/mods/track', textures },
  })
  wrappers.push(wrapper)
  await wrapper.setProps({ isOpen: true })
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
  vi.mocked(scanBannerLibrary).mockResolvedValue([square, wide])
  vi.mocked(renderBanner).mockImplementation(async (r) => ({
    path: `/out/${r.textureName}.png`,
    width: r.width,
    height: r.height,
  }))
  vi.mocked(keepBannerRender).mockImplementation(async (p) => p.replace('/out/', '/kept/'))
  vi.mocked(clearBannerPreviews).mockResolvedValue(undefined)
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
    await mountPicker()

    expect(document.body.textContent).toContain('exact fit')
    expect(document.body.textContent).toContain('300% stretch')
  })

  it('prompts to choose a banner before anything is rendered', async () => {
    await mountPicker()

    expect(document.body.textContent).toContain('Choose a banner to preview')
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

  it('applies the previewed render from the lasting folder, then closes', async () => {
    const { wrapper, vm } = await mountPicker()
    clickBanner('wide')
    await flush()

    await vm.handleApply()

    const applied = wrapper.emitted('apply')?.[0]?.[0] as { sourcePath: string }[]
    expect(applied.map((m) => m.sourcePath)).toEqual(['/kept/board.dds.png'])
    expect(wrapper.emitted('update:isOpen')?.at(-1)).toEqual([false])
  })

  it('stays open and shows the error when the result cannot be prepared', async () => {
    const { wrapper, vm } = await mountPicker()
    clickBanner('wide')
    await flush()
    vi.mocked(keepBannerRender).mockRejectedValueOnce('disk full')

    await vm.handleApply()

    expect(vm.applyError).toBe('disk full')
    expect(wrapper.emitted('apply')).toBeUndefined()
  })

  it('applies nothing when no banner has been rendered yet', async () => {
    const { wrapper, vm } = await mountPicker()

    await vm.handleApply()

    expect(wrapper.emitted('apply')).toBeUndefined()
  })

  it('ignores apply when there are no textures', async () => {
    const { wrapper, vm } = await mountPicker([])

    await vm.handleApply()

    expect(wrapper.emitted('apply')).toBeUndefined()
  })

  it('applies one banner to every selected texture at its own size', async () => {
    const { wrapper, vm } = await mountPicker([texture, second])
    clickBanner('wide')
    await flush()

    expect(document.body.textContent).toContain('Pick a banner for 2 textures')
    expect(document.body.textContent).toContain('Use for 2 textures')
    await vm.handleApply()

    const applied = wrapper.emitted('apply')?.[0]?.[0] as {
      texture: Texture
      sourceWidth: number
    }[]
    expect(applied.map((m) => [m.texture.id, m.sourceWidth])).toEqual([
      ['t1', 512],
      ['t2', 256],
    ])
  })

  it('forgets the pick and clears the scratch previews when it closes', async () => {
    const { wrapper, vm } = await mountPicker()
    clickBanner('wide')
    await flush()

    await wrapper.setProps({ isOpen: false })
    await flush()

    expect(vm.selected).toBeUndefined()
    expect(clearBannerPreviews).toHaveBeenCalled()
  })

  it('shows the first-run message until a folder is chosen', async () => {
    const { loadBannerFolder } = await import('@/lib/bannerLibraryStore')
    vi.mocked(loadBannerFolder).mockResolvedValueOnce(undefined)

    await mountPicker()

    expect(document.body.textContent).toContain('Choose the folder that holds your banner images')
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
})

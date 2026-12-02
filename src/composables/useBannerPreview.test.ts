import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import type { BannerEntry, Texture } from '@/types/index'
import { resetBannerLibrary, useBannerLibrary } from './useBannerLibrary'
import { useBannerPreview } from './useBannerPreview'

vi.mock('@/lib/tauri', () => ({
  scanBannerLibrary: vi.fn(),
  renderBanner: vi.fn(),
  previewReplacementImage: vi.fn(async (p: string) => `data:${p}`),
}))
vi.mock('@/lib/bannerLibraryStore', () => ({
  DEFAULT_BANNER_SETTINGS: { backdrop: '#ffffff', fit: 'stretch', keepStockTransparency: true },
  loadBannerFolder: vi.fn(),
  saveBannerFolder: vi.fn(),
  loadBannerSettings: vi.fn(),
  saveBannerSettings: vi.fn(),
}))

import { previewReplacementImage, renderBanner } from '@/lib/tauri'

const banner: BannerEntry = { id: 'a', name: 'a', path: '/lib/a.png', width: 4, height: 1 }
const texture = {
  id: 't',
  name: 'b.dds',
  path: '/m/t.kn5',
  source: 'kn5',
  category: 'props',
  width: 8,
  height: 2,
} as Texture
const otherTexture = { ...texture, id: 'u' } as Texture

async function flush() {
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0))
  await nextTick()
}

const mounted: { unmount: () => void }[] = []

function setup() {
  const current = ref<Texture | undefined>(texture)
  const modPath = ref('/m')
  let preview!: ReturnType<typeof useBannerPreview>
  let library!: ReturnType<typeof useBannerLibrary>
  const wrapper = mount(
    defineComponent({
      setup() {
        library = useBannerLibrary()
        preview = useBannerPreview(current, modPath)
        return {}
      },
      template: '<div/>',
    }),
  )
  mounted.push(wrapper)
  return {
    current,
    get preview() {
      return preview
    },
    get library() {
      return library
    },
  }
}

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
})

beforeEach(() => {
  vi.clearAllMocks()
  resetBannerLibrary()
  vi.mocked(renderBanner).mockResolvedValue({ path: '/out/a.png', width: 8, height: 2 })
})

describe('useBannerPreview', () => {
  it('renders nothing until a banner is picked', async () => {
    setup()
    await flush()
    expect(renderBanner).not.toHaveBeenCalled()
  })

  it('renders a preview when a banner is picked', async () => {
    const { preview } = setup()

    preview.selected.value = banner
    await flush()

    expect(preview.previewUrl.value).toBe('data:/out/a.png')
    expect(preview.rendered.value).toEqual({ path: '/out/a.png', width: 8, height: 2 })
    expect(preview.isRendering.value).toBe(false)
  })

  it('renders again when an option changes', async () => {
    const { preview, library } = setup()
    preview.selected.value = banner
    await flush()

    await library.updateSettings({ fit: 'cover' })
    await flush()

    expect(renderBanner).toHaveBeenCalledTimes(2)
    expect(vi.mocked(renderBanner).mock.calls[1][0].fit).toBe('cover')
  })

  it('renders again, on that board only, when a board of the texture is picked', async () => {
    const { preview, library } = setup()
    preview.selected.value = banner
    await flush()

    library.part.value = { x: 0, y: 1, width: 8, height: 1 }
    await flush()

    expect(renderBanner).toHaveBeenCalledTimes(2)
    expect(vi.mocked(renderBanner).mock.calls[1][0].region).toEqual({
      x: 0,
      y: 1,
      width: 8,
      height: 1,
    })
  })

  it('shows the error, keeps the last good picture and stops it being applied when rendering fails', async () => {
    const { preview } = setup()
    preview.selected.value = banner
    await flush()
    vi.mocked(renderBanner).mockRejectedValueOnce('render failed')

    preview.selected.value = { ...banner, id: 'b' }
    await flush()

    expect(preview.error.value).toBe('render failed')
    expect(preview.previewUrl.value).toBe('data:/out/a.png')
    expect(preview.rendered.value).toBeUndefined()
    expect(preview.isRendering.value).toBe(false)
  })

  it('runs one render at a time and shows only the newest options', async () => {
    const { preview } = setup()
    let finishSlow!: (v: { path: string; width: number; height: number }) => void
    vi.mocked(renderBanner)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishSlow = resolve
          }),
      )
      .mockResolvedValueOnce({ path: '/out/fast.png', width: 8, height: 2 })

    preview.selected.value = banner
    await nextTick()
    preview.selected.value = { ...banner, id: 'b' }
    preview.selected.value = { ...banner, id: 'c' }
    await flush()
    expect(renderBanner).toHaveBeenCalledTimes(1)
    expect(preview.isRendering.value).toBe(true)

    finishSlow({ path: '/out/slow.png', width: 8, height: 2 })
    await flush()

    expect(renderBanner).toHaveBeenCalledTimes(2)
    expect(preview.rendered.value?.path).toBe('/out/fast.png')
    expect(vi.mocked(previewReplacementImage)).not.toHaveBeenCalledWith('/out/slow.png')
    expect(preview.isRendering.value).toBe(false)
  })

  it('says a missing flag file is missing, in plain words', async () => {
    const { preview, library } = setup()
    await library.updateSettings({ backgroundPath: '/gone/flag.png' })
    vi.mocked(renderBanner).mockRejectedValueOnce('banner image could not be processed: introuvable')

    preview.selected.value = banner
    await flush()

    expect(preview.error.value).toContain('flag or image could not be found')
  })

  it('forgets the pick when the texture changes', async () => {
    const { preview, current } = setup()
    preview.selected.value = banner
    await flush()

    current.value = otherTexture
    await flush()

    expect(preview.selected.value).toBeUndefined()
    expect(preview.previewUrl.value).toBeUndefined()
  })

  it('can be cleared explicitly', async () => {
    const { preview } = setup()
    preview.selected.value = banner
    await flush()

    preview.clear()

    expect(preview.rendered.value).toBeUndefined()
    expect(preview.error.value).toBeUndefined()
  })

  it('does nothing when there is no texture', async () => {
    const { preview, current } = setup()
    current.value = undefined
    preview.selected.value = banner
    await flush()

    expect(renderBanner).not.toHaveBeenCalled()
  })
})

import { clearInvokeHandlers, mockInvokeHandler } from '@tauri-apps/api'
import { listen } from '@tauri-apps/api/event'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { toast } from 'vue-sonner'
import { clearMockStore } from '@/__mocks__/tauri-store'
import { saveModState, textureStableKey } from '@/lib/replacementStore'
import type { Mod, Texture } from '@/types/index'
import { useTextures } from './useTextures'

vi.mock('vue-sonner', () => ({ toast: { warning: vi.fn() } }))

async function withSetup<T>(composable: () => T): Promise<{ result: T; unmount: () => void }> {
  let result!: T
  const App = defineComponent({
    setup() {
      result = composable()
      return {}
    },
    template: '<div/>',
  })
  const wrapper = mount(App)
  await nextTick()
  return { result, unmount: () => wrapper.unmount() }
}

const baseMod: Mod = {
  modType: 'car',
  path: '/mods/ferrari',
  meta: { name: 'Ferrari', folderName: 'ferrari', author: '', version: '', description: '' },
  files: [],
  kn5Files: ['car.kn5'],
  skinFolders: [],
}

function makeTexture(overrides: Partial<Texture> = {}): Texture {
  return {
    id: 'tex1',
    name: 'body.dds',
    path: '/mods/ferrari/car.kn5',
    source: 'kn5',
    category: 'body',
    width: 1024,
    height: 1024,
    format: 'BC3',
    previewUrl: 'data:image/png;base64,abc',
    isDecoded: true,
    ...overrides,
  }
}

type EventHandler = (e: { payload: unknown }) => void
let capturedHandlers: Map<string, EventHandler>

beforeEach(() => {
  clearInvokeHandlers()
  mockInvokeHandler('cancel_decode', () => undefined)
  capturedHandlers = new Map()
  vi.mocked(listen).mockImplementation(async (eventName, handler) => {
    capturedHandlers.set(eventName, handler as EventHandler)
    return () => {}
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function emitDecodeTexture(texture: Texture) {
  capturedHandlers.get('decode-texture')?.({ payload: texture })
}

describe('useTextures', () => {
  it('init loads textures progressively via events', async () => {
    const textureList = [makeTexture({ id: 'tex1' }), makeTexture({ id: 'tex2' })]
    mockInvokeHandler('decode_mod_textures', () => {
      for (const t of textureList) emitDecodeTexture(t)
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)
    await nextTick()

    expect(result.textures.value).toHaveLength(2)
    expect(result.isDecoding.value).toBe(false)
    unmount()
  })

  it('init registers decode-texture and decode-progress listeners', async () => {
    mockInvokeHandler('decode_mod_textures', () => undefined)

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    expect(listen).toHaveBeenCalledWith('decode-texture', expect.any(Function))
    expect(listen).toHaveBeenCalledWith('decode-progress', expect.any(Function))
    unmount()
  })

  it('toggleSelect adds id to selected', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'tex1' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    expect(result.selected.value.has('tex1')).toBe(false)
    result.toggleSelect('tex1')
    expect(result.selected.value.has('tex1')).toBe(true)
    unmount()
  })

  it('toggleSelect removes id when already selected', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'tex1' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    result.toggleSelect('tex1')
    expect(result.selected.value.has('tex1')).toBe(true)
    result.toggleSelect('tex1')
    expect(result.selected.value.has('tex1')).toBe(false)
    unmount()
  })

  it('selectAll selects all texture ids', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      for (const id of ['a', 'b', 'c']) emitDecodeTexture(makeTexture({ id }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    result.selectAll()
    expect(result.selected.value.size).toBe(3)
    expect(result.selected.value.has('a')).toBe(true)
    expect(result.selected.value.has('b')).toBe(true)
    expect(result.selected.value.has('c')).toBe(true)
    unmount()
  })

  it('deselectAll clears selection', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      for (const id of ['a', 'b']) emitDecodeTexture(makeTexture({ id }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    result.selectAll()
    expect(result.selected.value.size).toBe(2)
    result.deselectAll()
    expect(result.selected.value.size).toBe(0)
    unmount()
  })

  it('filteredTextures returns all when category is all', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'a', category: 'body' }))
      emitDecodeTexture(makeTexture({ id: 'b', category: 'interior' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    expect(result.filteredTextures('all')).toHaveLength(2)
    unmount()
  })

  it('filteredTextures filters by category', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'a', category: 'body' }))
      emitDecodeTexture(makeTexture({ id: 'b', category: 'interior' }))
      emitDecodeTexture(makeTexture({ id: 'c', category: 'body' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    const bodyTextures = result.filteredTextures('body')
    expect(bodyTextures).toHaveLength(2)
    expect(bodyTextures.every((t) => t.category === 'body')).toBe(true)
    unmount()
  })

  it('filteredTextures finds the sponsors by name, beside their own category', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'a', name: 'pit_banner_001.dds', category: 'props' }))
      emitDecodeTexture(makeTexture({ id: 'b', name: 'concrete.dds', category: 'props' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    expect(result.filteredTextures('sponsors').map((t) => t.id)).toEqual(['a'])
    expect(result.filteredTextures('props')).toHaveLength(2)
    unmount()
  })

  it('cleanup cancels decode and resets state', async () => {
    const unlistenFn = vi.fn()
    vi.mocked(listen).mockImplementation(async (eventName, handler) => {
      capturedHandlers.set(eventName, handler as EventHandler)
      return unlistenFn
    })
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'a' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)
    await result.cleanup()

    expect(unlistenFn).toHaveBeenCalled()
    expect(result.textures.value).toHaveLength(0)
    expect(result.isDecoding.value).toBe(false)
    unmount()
  })

  it('cleanup calls cancel_decode when decoding is in progress', async () => {
    let resolveDecoding!: () => void
    const pending = new Promise<void>((r) => {
      resolveDecoding = r
    })
    mockInvokeHandler('decode_mod_textures', () => pending)

    const { result, unmount } = await withSetup(() => useTextures())
    result.init(baseMod) // intentionally not awaited — keep decoding

    await nextTick()
    await nextTick()

    expect(result.isDecoding.value).toBe(true)
    await result.cleanup()

    expect(result.isDecoding.value).toBe(false)
    expect(result.textures.value).toHaveLength(0)

    resolveDecoding()
    unmount()
  })

  it('applyReplacements sets replacement on matched textures', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'tex1', width: 1024, height: 1024 }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    const replacement = {
      texture: result.textures.value[0],
      sourcePath: '/import/body.png',
      previewUrl: 'data:image/png;base64,new',
      sourceWidth: 2048,
      sourceHeight: 2048,
      hasDimensionMismatch: true,
    }
    result.applyReplacements([replacement])

    const updated = result.textures.value.find((t) => t.id === 'tex1')
    expect(updated?.replacement?.sourcePath).toBe('/import/body.png')
    expect(updated?.replacement?.width).toBe(2048)
    unmount()
  })

  it('filteredTextures filters by preview category', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'a', category: 'preview' }))
      emitDecodeTexture(makeTexture({ id: 'b', category: 'body' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    const filtered = result.filteredTextures('preview')
    expect(filtered).toHaveLength(1)
    expect(filtered[0].category).toBe('preview')
    unmount()
  })

  it('applyReplacements leaves unmatched textures unchanged', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'tex1' }))
      emitDecodeTexture(makeTexture({ id: 'tex2' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    result.applyReplacements([
      {
        texture: result.textures.value.find((t) => t.id === 'tex1') as Texture,
        sourcePath: '/import/body.png',
        previewUrl: 'data:image/png;base64,x',
        sourceWidth: 1024,
        sourceHeight: 1024,
        hasDimensionMismatch: false,
      },
    ])

    expect(result.textures.value.find((t) => t.id === 'tex1')?.replacement).toBeDefined()
    expect(result.textures.value.find((t) => t.id === 'tex2')?.replacement).toBeUndefined()
    unmount()
  })

  it('revertReplacement removes replacement from texture', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'tex1' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    result.applyReplacements([
      {
        texture: result.textures.value[0],
        sourcePath: '/import/body.png',
        previewUrl: 'data:image/png;base64,x',
        sourceWidth: 1024,
        sourceHeight: 1024,
        hasDimensionMismatch: false,
      },
    ])
    expect(result.textures.value[0].replacement).toBeDefined()

    result.revertReplacement('tex1')
    expect(result.textures.value[0].replacement).toBeUndefined()
    unmount()
  })

  it('revertAll removes all replacements', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'a' }))
      emitDecodeTexture(makeTexture({ id: 'b' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)

    result.applyReplacements([
      {
        texture: result.textures.value.find((t) => t.id === 'a') as Texture,
        sourcePath: '/import/a.png',
        previewUrl: 'data:image/png;base64,x',
        sourceWidth: 1024,
        sourceHeight: 1024,
        hasDimensionMismatch: false,
      },
      {
        texture: result.textures.value.find((t) => t.id === 'b') as Texture,
        sourcePath: '/import/b.png',
        previewUrl: 'data:image/png;base64,y',
        sourceWidth: 1024,
        sourceHeight: 1024,
        hasDimensionMismatch: false,
      },
    ])
    expect(result.textures.value.every((t) => t.replacement !== undefined)).toBe(true)

    result.revertAll()
    expect(result.textures.value.every((t) => t.replacement === undefined)).toBe(true)
    unmount()
  })

  it('restoreReplacements is a no-op when no saved state exists', async () => {
    mockInvokeHandler('decode_mod_textures', () => {
      emitDecodeTexture(makeTexture({ id: 'tex1' }))
      return undefined
    })

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)
    await result.restoreReplacements('/mods/ferrari')

    expect(result.textures.value[0].replacement).toBeUndefined()
    unmount()
  })

  it('setImportFolder updates lastImportFolder', async () => {
    mockInvokeHandler('decode_mod_textures', () => undefined)

    const { result, unmount } = await withSetup(() => useTextures())
    await result.init(baseMod)
    result.setImportFolder('/import/folder')

    expect(result.lastImportFolder.value).toBe('/import/folder')
    unmount()
  })

  it('init while decoding cancels previous decode and restarts', async () => {
    let resolveFirst!: () => void
    const firstPending = new Promise<void>((r) => {
      resolveFirst = r
    })
    mockInvokeHandler('decode_mod_textures', () => firstPending)

    const { result, unmount } = await withSetup(() => useTextures())
    result.init(baseMod)
    await nextTick()
    await nextTick()

    expect(result.isDecoding.value).toBe(true)

    mockInvokeHandler('decode_mod_textures', () => undefined)
    await result.init(baseMod)
    await nextTick()

    expect(result.isDecoding.value).toBe(false)

    resolveFirst()
    unmount()
  })

  describe('restoreReplacements with files that went missing', () => {
    async function restoreWith(previewFails: boolean, count: number) {
      clearMockStore()
      vi.mocked(toast.warning).mockClear()
      mockInvokeHandler('decode_mod_textures', () => {
        for (let i = 0; i < count; i++)
          emitDecodeTexture(makeTexture({ id: `tex${i}`, name: `t${i}.dds` }))
        return undefined
      })
      mockInvokeHandler('preview_replacement_image', () => {
        if (previewFails) throw new Error('file not found')
        return 'data:image/png;base64,abc'
      })
      const { result, unmount } = await withSetup(() => useTextures())
      await result.init(baseMod)
      await saveModState(baseMod.path, {
        replacements: Array.from({ length: count }, (_, i) => ({
          textureKey: textureStableKey(`t${i}.dds`, '/mods/ferrari/car.kn5'),
          sourcePath: `/gone/t${i}.png`,
          sourceWidth: 1024,
          sourceHeight: 1024,
        })),
      })
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      await result.restoreReplacements(baseMod.path)
      return { result, unmount }
    }

    it('tells the user when a saved replacement file is gone', async () => {
      const { result, unmount } = await restoreWith(true, 1)

      expect(toast.warning).toHaveBeenCalledWith(
        expect.stringContaining('1 saved replacement was dropped'),
      )
      expect(result.textures.value[0].replacement).toBeUndefined()
      unmount()
    })

    it('counts every dropped replacement', async () => {
      const { unmount } = await restoreWith(true, 2)

      expect(toast.warning).toHaveBeenCalledWith(
        expect.stringContaining('2 saved replacements were dropped'),
      )
      unmount()
    })

    it('stays quiet when every saved file is still there', async () => {
      const { result, unmount } = await restoreWith(false, 1)

      expect(toast.warning).not.toHaveBeenCalled()
      expect(result.textures.value[0].replacement).toBeDefined()
      unmount()
    })
  })
})

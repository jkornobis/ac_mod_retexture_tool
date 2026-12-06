import { ref, shallowRef } from 'vue'
import { toast } from 'vue-sonner'
import { measurePicture } from '@/lib/opacity'
import { sponsorHint, sponsorIds } from '@/lib/sponsorTag'
import { twinKey } from '@/lib/twins'
import { loadModState, saveModState, textureStableKey } from '@/lib/replacementStore'
import {
  cancelDecode,
  decodeModTextures,
  onDecodeProgress,
  onDecodeTexture,
  previewReplacementImage,
} from '@/lib/tauri'
import type {
  MatchedTexture,
  Mod,
  PictureMeasure,
  ProgressInfo,
  Texture,
  TextureCategory,
} from '@/types/index'

const textures = ref<Texture[]>([])
const selected = ref<Set<string>>(new Set())
const decodeProgress = ref<ProgressInfo>({ current: 0, total: 0, label: '' })
const isDecoding = ref(false)
const currentModPath = ref<string | undefined>(undefined)
const lastImportFolder = ref<string | undefined>(undefined)
/** What a small copy of each texture showed, read for the sponsor candidates only. */
const measures = shallowRef<ReadonlyMap<string, PictureMeasure>>(new Map())

async function persist() {
  if (!currentModPath.value) return
  await saveModState(currentModPath.value, {
    importFolder: lastImportFolder.value,
    replacements: textures.value
      .filter((t) => t.replacement != null)
      .map((t) => ({
        textureKey: textureStableKey(t.name, t.path),
        sourcePath: t.replacement?.sourcePath ?? '',
        sourceWidth: t.replacement?.width ?? 0,
        sourceHeight: t.replacement?.height ?? 0,
      })),
  })
}

export function useTextures() {
  let unlisten: (() => void) | null = null

  function reset() {
    textures.value = []
    selected.value = new Set()
    decodeProgress.value = { current: 0, total: 0, label: '' }
    isDecoding.value = false
    currentModPath.value = undefined
    lastImportFolder.value = undefined
    if (unlisten) {
      unlisten()
      unlisten = null
    }
  }

  async function init(mod: Mod) {
    if (isDecoding.value) {
      await cancelDecode()
    }
    reset()
    currentModPath.value = mod.path
    isDecoding.value = true

    const unlistenTexture = await onDecodeTexture((tex) => {
      textures.value = [...textures.value, tex]
    })

    const unlistenProgress = await onDecodeProgress((info) => {
      decodeProgress.value = info
    })

    unlisten = () => {
      unlistenTexture()
      unlistenProgress()
    }

    try {
      await decodeModTextures(mod.path, mod.modType)
    } finally {
      isDecoding.value = false
    }
  }

  async function restoreReplacements(modPath: string): Promise<void> {
    if (modPath !== currentModPath.value) return
    const state = await loadModState(modPath)
    if (!state || state.replacements.length === 0) return

    if (state.importFolder) lastImportFolder.value = state.importFolder

    const byKey = new Map(textures.value.map((t) => [textureStableKey(t.name, t.path), t]))
    let unreadable = 0
    const matched: MatchedTexture[] = (
      await Promise.all(
        state.replacements.map(async ({ textureKey, sourcePath, sourceWidth, sourceHeight }) => {
          const texture = byKey.get(textureKey)
          if (!texture) return null
          try {
            const previewUrl = await previewReplacementImage(sourcePath)
            return {
              texture,
              sourcePath,
              previewUrl,
              sourceWidth,
              sourceHeight,
              hasDimensionMismatch:
                sourceWidth !== texture.width || sourceHeight !== texture.height,
            } satisfies MatchedTexture
          } catch (err) {
            console.warn(`Failed to restore replacement for ${textureKey}:`, sourcePath, err)
            unreadable += 1
            return null
          }
        }),
      )
    ).filter((m): m is MatchedTexture => m !== null)

    if (matched.length > 0 && modPath === currentModPath.value) applyReplacements(matched)
    if (unreadable > 0 && modPath === currentModPath.value) {
      toast.warning(
        `${unreadable} saved replacement${unreadable === 1 ? ' was' : 's were'} dropped: the image file is missing or unreadable.`,
      )
    }
  }

  function setImportFolder(folder: string) {
    lastImportFolder.value = folder
    persist().catch((err) => console.error('Failed to persist import folder:', err))
  }

  function toggleSelect(id: string) {
    const next = new Set(selected.value)
    if (next.has(id)) {
      next.delete(id)
    } else {
      next.add(id)
    }
    selected.value = next
  }

  function selectAll() {
    selected.value = new Set(textures.value.map((t) => t.id))
  }

  function selectIds(ids: string[]) {
    selected.value = new Set(ids)
  }

  function deselectAll() {
    selected.value = new Set()
  }

  function filteredTextures(category: TextureCategory): Texture[] {
    if (category === 'all') return textures.value
    if (category === 'sponsors') {
      const tagged = sponsorIds(textures.value, measures.value)
      return textures.value.filter((t) => tagged.has(t.id))
    }
    return textures.value.filter((t) => t.category === category)
  }

  /** Reads each candidate sponsor texture, so fences, meshes and plain walls drop out. */
  async function measureSponsorCandidates() {
    const todo = textures.value.filter(
      (t) => t.previewUrl && !measures.value.has(t.id) && sponsorHint(t) !== undefined,
    )
    const CHUNK = 24
    for (let i = 0; i < todo.length; i += CHUNK) {
      const found = await Promise.all(
        todo.slice(i, i + CHUNK).map(async (t) => [t.id, await measurePicture(t.previewUrl)] as const),
      )
      const next = new Map(measures.value)
      for (const [id, look] of found) if (look) next.set(id, look)
      measures.value = next
    }
  }

  function applyReplacements(matched: MatchedTexture[]) {
    const byId = new Map(matched.map((m) => [m.texture.id, m]))
    const byTwin = new Map(matched.map((m) => [twinKey(m.texture), m]))
    textures.value = textures.value.map((t) => {
      const match = byId.get(t.id) ?? byTwin.get(twinKey(t))
      if (!match) return t
      return {
        ...t,
        replacement: {
          sourcePath: match.sourcePath,
          previewUrl: match.previewUrl,
          width: match.sourceWidth,
          height: match.sourceHeight,
        },
      }
    })
    persist().catch((err) => console.error('Failed to persist replacements:', err))
  }

  function revertReplacement(id: string) {
    const key = twinKey(textures.value.find((t) => t.id === id) ?? ({ id } as Texture))
    textures.value = textures.value.map((t) =>
      t.id === id || twinKey(t) === key ? { ...t, replacement: undefined } : t,
    )
    persist().catch((err) => console.error('Failed to persist revert:', err))
  }

  function revertAll() {
    textures.value = textures.value.map((t) => ({ ...t, replacement: undefined }))
    persist().catch((err) => console.error('Failed to persist revert all:', err))
  }

  async function cleanup() {
    if (isDecoding.value) {
      await cancelDecode()
    }
    reset()
  }

  return {
    textures,
    selected,
    decodeProgress,
    isDecoding,
    lastImportFolder,
    init,
    restoreReplacements,
    setImportFolder,
    toggleSelect,
    selectAll,
    selectIds,
    deselectAll,
    filteredTextures,
    measureSponsorCandidates,
    applyReplacements,
    revertReplacement,
    revertAll,
    cleanup,
  }
}

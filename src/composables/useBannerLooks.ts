import { ref } from 'vue'
import { loadSavedLooks, saveSavedLooks } from '@/lib/bannerLibraryStore'
import { type Look, LOOKS, lookOf } from '@/lib/bannerLooks'
import type { SavedLook } from '@/types/index'
import { useBannerLibrary } from './useBannerLibrary'

const saved = ref<SavedLook[]>([])
const lastLookId = ref<string | undefined>(undefined)
let isLoaded = false

export function resetBannerLooks() {
  saved.value = []
  lastLookId.value = undefined
  isLoaded = false
}

/** Starting looks for a banner, and the looks the user has kept. */
export function useBannerLooks() {
  const { settings, updateSettings } = useBannerLibrary()

  async function load() {
    if (isLoaded) return
    isLoaded = true
    saved.value = await loadSavedLooks()
  }

  async function apply(look: Look) {
    lastLookId.value = look.id
    await updateSettings({ ...look.settings })
  }

  /** Picks any look but the one just applied, so each press shows something different. */
  async function shuffle(random: () => number = Math.random) {
    const pool = [...LOOKS, ...saved.value].filter((look) => look.id !== lastLookId.value)
    const pick = pool[Math.floor(random() * pool.length)]
    if (pick) await apply(pick)
  }

  async function keepCurrent() {
    const look: SavedLook = {
      id: `mine-${Date.now()}`,
      name: `My look ${saved.value.length + 1}`,
      settings: lookOf(settings.value),
    }
    saved.value = [...saved.value, look]
    lastLookId.value = look.id
    await saveSavedLooks(saved.value)
  }

  async function forget(id: string) {
    saved.value = saved.value.filter((look) => look.id !== id)
    await saveSavedLooks(saved.value)
  }

  return { built: LOOKS, saved, lastLookId, load, apply, shuffle, keepCurrent, forget }
}

import { load } from '@tauri-apps/plugin-store'
import type { BannerSettings, SavedLook, TextureRegion } from '@/types/index'

const STORE_FILE = 'banner-library.json'
const FOLDER_KEY = 'folder'
const SETTINGS_KEY = 'settings'
const LOOKS_KEY = 'looks'
const CUTS_KEY = 'cuts'
const USAGE_KEY = 'usage'

export const DEFAULT_BANNER_SETTINGS: BannerSettings = {
  backdrop: '#ffffff',
  fit: 'stretch',
  backgroundPath: null,
  theme: 'colour',
  flagFit: 'cover',
  flagAlignX: 0.5,
  flagAlignY: 0.5,
  flagScalePercent: 100,
  logoColor: 'original',
  logoTurn: 'auto',
  turn: 'cw',
  pattern: 'stripes',
  patternColor: '#000000',
  patternCells: 8,
  clothOn: false,
  clothStyle: 'satin',
  clothWindy: 40,
  clothZoom: 100,
  clothStretch: 0,
  lines: 'none',
  linesCount: 48,
  linesShift: 0,
  foldsOverLogo: false,
  lastLogoId: null,
  tutorialSeen: false,
  alignX: 0.5,
  alignY: 0.5,
  scalePercent: 100,
  keepStockTransparency: true,
  advanced: false,
}

export async function saveBannerFolder(folder: string): Promise<void> {
  const store = await load(STORE_FILE)
  await store.set(FOLDER_KEY, folder)
  await store.save()
}

export async function loadBannerFolder(): Promise<string | undefined> {
  const store = await load(STORE_FILE)
  return (await store.get<string>(FOLDER_KEY)) ?? undefined
}

export async function saveBannerSettings(settings: BannerSettings): Promise<void> {
  const store = await load(STORE_FILE)
  await store.set(SETTINGS_KEY, settings)
  await store.save()
}

/** Settings saved by an older version may miss fields, so each one falls back to its default. */
export async function loadBannerSettings(): Promise<BannerSettings> {
  const store = await load(STORE_FILE)
  const saved = await store.get<Partial<BannerSettings> & { theme?: string }>(SETTINGS_KEY)
  // An older version kept the flag as a third theme; it is now a layer of its own.
  const theme = saved?.theme === 'pattern' ? 'pattern' : 'colour'
  // Two cloth styles were replaced; settings saved under the old names keep their closest successor.
  const renamed: Record<string, BannerSettings['clothStyle']> = {
    waves: 'satin',
    crumpled: 'flutter',
  }
  const clothStyle = renamed[saved?.clothStyle as string] ?? saved?.clothStyle
  return { ...DEFAULT_BANNER_SETTINGS, ...saved, theme, ...(clothStyle ? { clothStyle } : {}) }
}

export async function saveSavedLooks(looks: SavedLook[]): Promise<void> {
  const store = await load(STORE_FILE)
  await store.set(LOOKS_KEY, looks)
  await store.save()
}

export async function loadSavedLooks(): Promise<SavedLook[]> {
  const store = await load(STORE_FILE)
  return (await store.get<SavedLook[]>(LOOKS_KEY)) ?? []
}

/** The cuts the user made on a texture, so the same sheet is not cut again next time. */
export async function loadTextureCuts(key: string): Promise<TextureRegion[] | undefined> {
  const store = await load(STORE_FILE)
  const all = (await store.get<Record<string, TextureRegion[]>>(CUTS_KEY)) ?? {}
  return all[key]
}

export async function saveTextureCuts(key: string, boards: TextureRegion[] | undefined) {
  const store = await load(STORE_FILE)
  const all = { ...((await store.get<Record<string, TextureRegion[]>>(CUTS_KEY)) ?? {}) }
  if (boards) all[key] = boards
  else delete all[key]
  await store.set(CUTS_KEY, all)
  await store.save()
}

/** How often each step was edited, so what nobody touches can move out of the way. */
export async function bumpUsage(steps: string[]): Promise<void> {
  if (steps.length === 0) return
  const store = await load(STORE_FILE)
  const counts = { ...((await store.get<Record<string, number>>(USAGE_KEY)) ?? {}) }
  for (const step of steps) counts[step] = (counts[step] ?? 0) + 1
  await store.set(USAGE_KEY, counts)
  await store.save()
}

export async function loadUsage(): Promise<Record<string, number>> {
  const store = await load(STORE_FILE)
  return (await store.get<Record<string, number>>(USAGE_KEY)) ?? {}
}

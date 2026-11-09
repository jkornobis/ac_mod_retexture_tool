import { load } from '@tauri-apps/plugin-store'
import type { BannerSettings, SavedLook } from '@/types/index'

const STORE_FILE = 'banner-library.json'
const FOLDER_KEY = 'folder'
const SETTINGS_KEY = 'settings'
const LOOKS_KEY = 'looks'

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

import { load } from '@tauri-apps/plugin-store'
import type { BannerSettings } from '@/types/index'

const STORE_FILE = 'banner-library.json'
const FOLDER_KEY = 'folder'
const SETTINGS_KEY = 'settings'

export const DEFAULT_BANNER_SETTINGS: BannerSettings = {
  backdrop: '#ffffff',
  fit: 'stretch',
  backgroundPath: null,
  blend: 'normal',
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
  const saved = await store.get<Partial<BannerSettings>>(SETTINGS_KEY)
  return { ...DEFAULT_BANNER_SETTINGS, ...saved }
}

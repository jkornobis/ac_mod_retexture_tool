export type ModType = 'car' | 'track'

export interface ModMeta {
  name: string
  folderName: string
  author: string
  version: string
  description: string
}

export interface CarMeta {
  brand: string
  carClass: string
  bhp: number
  weight: number
}

export interface TrackMeta {
  country: string
  length: number
  pitboxes: number
}

export interface ModFile {
  name: string
  path: string
  fileType: 'kn5' | 'dds' | 'json' | 'folder' | 'other'
}

export interface SkinFolder {
  name: string
  path: string
  files: ModFile[]
}

export interface Mod {
  modType: ModType
  path: string
  meta: ModMeta
  carMeta?: CarMeta
  trackMeta?: TrackMeta
  files: ModFile[]
  kn5Files: string[]
  skinFolders: SkinFolder[]
}

export type TextureCategory =
  | 'all'
  | 'body'
  | 'livery'
  | 'interior'
  | 'wheels'
  | 'road'
  | 'terrain'
  | 'buildings'
  | 'props'
  | 'sky'
  | 'other'
  | 'preview'

export type TextureSource = 'kn5' | 'skin'

export interface Texture {
  id: string
  name: string
  path: string
  source: TextureSource
  kn5File?: string
  skinFolder?: string
  category: TextureCategory
  width: number
  height: number
  format: string
  previewUrl: string
  isDecoded: boolean
  replacement?: TextureReplacement
}

export interface TextureReplacement {
  sourcePath: string
  previewUrl: string
  width: number
  height: number
}

export interface BannerEntry {
  id: string
  name: string
  path: string
  width: number
  height: number
}

export type FitMode = 'stretch' | 'contain' | 'cover'

export type StockSource =
  | { source: 'kn5'; kn5Path: string; textureName: string }
  | { source: 'skin'; modPath: string; filePath: string }

/** 0 is left or top, 0.5 the middle, 1 right or bottom. */
/** How the banner mixes with the background: multiply drops its white, screen drops its black. */
export type BlendMode = 'normal' | 'multiply' | 'screen'

export type Anchor = 0 | 0.5 | 1

export interface BannerPlacement {
  alignX: number
  alignY: number
  /** Multiplies the fitted size: 1 is as fitted, 0.5 half. */
  scale: number
}

export interface BannerSettings {
  backdrop: string
  fit: FitMode
  /** An image that fills the texture in place of the plain background colour. */
  backgroundPath: string | null
  blend: BlendMode
  alignX: Anchor
  alignY: Anchor
  /** Percent of the fitted size. */
  scalePercent: number
  keepStockTransparency: boolean
}

export interface FlagPreset {
  name: string
  path: string
}

export interface RenderBannerRequest {
  bannerPath: string
  width: number
  height: number
  backdrop: string
  fit: FitMode
  placement: BannerPlacement
  blend: BlendMode
  backgroundPath?: string
  textureName: string
  stock?: StockSource
}

export interface RenderedBanner {
  path: string
  width: number
  height: number
}

export interface ProgressInfo {
  current: number
  total: number
  label: string
}

export interface TextureReplacementOpt {
  textureId: string
  sourcePath: string
  kn5File?: string
  textureName: string
  skinFolder?: string
  originalFormat: string
  heroImagePath?: string
}

export interface RepackOptions {
  modPath: string
  outputPath: string
  meta: ModMeta
  carMeta?: CarMeta
  trackMeta?: TrackMeta
  replacements: TextureReplacementOpt[]
}

/** Raw IPC response from scan_import_folder — textureId is resolved to Texture after the call. */
export interface MatchedTextureRaw {
  textureId: string
  sourcePath: string
  previewUrl: string
  sourceWidth: number
  sourceHeight: number
  hasDimensionMismatch: boolean
}

/** Hydrated match with the full Texture object, used in UI components. */
export interface MatchedTexture {
  texture: Texture
  sourcePath: string
  previewUrl: string
  sourceWidth: number
  sourceHeight: number
  hasDimensionMismatch: boolean
}

export interface UnmatchedFile {
  name: string
  reason: string
}

export interface ImportScanResult {
  matched: MatchedTextureRaw[]
  unmatched: UnmatchedFile[]
}

export type EnhanceModel =
  | 'RealESRGAN_General_x4_v3'
  | 'realesr-animevideov3-x4'
  | '4xLSDIRCompactC3'
  | '4xNomos8kSC'
  | '4x_NMKD-Siax_200k'
export type EnhanceScale = 2 | 4

export interface EnhanceOptions {
  scale: EnhanceScale
  model: EnhanceModel
}

export interface EnhanceResult {
  outputPath: string
  previewUrl: string
  width: number
  height: number
}

export type TextureDensity = 'sm' | 'md' | 'lg'

export type AccentKey = 'cobalt' | 'crimson' | 'papaya' | 'brg'

export interface AcInstall {
  path: string
  detectedAt: string
  source: 'auto' | 'manual' | 'env'
  version?: string
}

export interface AcInstallInfo {
  path: string
  version?: string
  carCount: number
  trackCount: number
}

export interface AcProbeResult {
  path: string
  label: string
  status: 'pending' | 'active' | 'hit' | 'miss'
}

export type AcDetectPhase = 'idle' | 'detecting' | 'detected' | 'not_found'

export interface LibraryEntry {
  id: string
  modType: ModType
  path: string
  name: string
  isKunos: boolean
  author?: string
  textureCount: number
  brand?: string
  bhp?: number
  weight?: number
  year?: number
  skinCount?: number
  country?: string
  length?: number
  pitboxes?: number
  layouts?: number
  badgePath?: string
  skinPreviewPath?: string
}

export interface RecentMod {
  id: string
  modType: ModType
  name: string
  folderName: string
  path: string
  lastOpenedAt: number
  author?: string
  textureCount?: number
  trackLength?: number
  pitboxes?: number
  country?: string
  carBhp?: number
  carBrand?: string
}

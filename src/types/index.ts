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
  | 'sponsors'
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
  /** Seconds since 1970 when the file was last written; 0 when unknown. */
  modified?: number
}

/** What a small copy of a picture says about it. All between 0 and 1. */
export interface PictureMeasure {
  /** The share that is drawn, not see-through. */
  solid: number
  /** How colourful the drawn part is, on average. */
  chroma: number
  /** The gap between its dark and light ends, ignoring the extremes. */
  contrast: number
  /** The share that has the violet-blue of a normal map (a surface relief, not a picture). */
  normal: number
}

/** How sure a name or shape is: a sponsor word says so; a brand or a long strip only suggests it. */
export type SponsorHint = 'strong' | 'weak'

export type FitMode = 'stretch' | 'contain' | 'cover'

export type StockSource =
  | { source: 'kn5'; kn5Path: string; textureName: string }
  | { source: 'skin'; modPath: string; filePath: string }

/** The logo as drawn, with every colour flipped, or all white. */
export type LogoColor = 'original' | 'inverted' | 'white'

/** Which way up the logo goes on a flag that is laid flat while it is worked on. */
export type LogoTurn = 'auto' | 'off' | 'rotate'

/** How a tall texture is worked on: laid flat, then turned back a quarter right or left. */
export type Turn = 'none' | 'cw' | 'ccw'

/** How the cloth hangs: broad satin sweeps, a flag fluttering from its pole, or folds across the corner. */
export type ClothStyle = 'satin' | 'flutter' | 'diagonal'

/** A plain construction behind the logo. */
export type PatternStyle = 'stripes' | 'diagonal' | 'checker'

/** Fine lines raised as a relief in the background, with the pattern, under the flag and logo. */
export type LineStyle = 'none' | 'ribbon' | 'streams' | 'crossing'

/** 0 is left or top, 0.5 the middle, 1 right or bottom. */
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
  /** A flag or image laid over the background colour or pattern; none when empty. */
  backgroundPath: string | null
  /** The background is the plain colour or the pattern; the other is kept for later. */
  theme: 'colour' | 'pattern'
  /** How the flag or image sits, like the logo's own fit, position and size. */
  flagFit: FitMode
  flagAlignX: Anchor
  flagAlignY: Anchor
  flagScalePercent: number
  logoColor: LogoColor
  logoTurn: LogoTurn
  /** Lay a tall texture flat while composing it, then turn it back. */
  turn: Turn
  /** The pattern used when the theme is a pattern; its first colour is the backdrop. */
  pattern: PatternStyle
  patternColor: string
  /** How many bands or squares fit along the longer side. */
  patternCells: number
  clothOn: boolean
  clothStyle: ClothStyle
  /** 0 is a calm flag, 100 a strong wind. */
  clothWindy: number
  /** Percent: 100 as designed, more makes broader, simpler folds. */
  clothZoom: number
  /** -100 draws the folds out tall, 100 draws them out wide. */
  clothStretch: number
  lines: LineStyle
  /** Lines in a full ribbon: more is denser. */
  linesCount: number
  /** Percent of the height the lines are slid down; negative slides them up. */
  linesShift: number
  /** The folds cross the logo too, instead of the logo sitting flat on the cloth. */
  foldsOverLogo: boolean
  /** The logo picked last, so the next texture starts with it. */
  lastLogoId: string | null
  /** The first-run tutorial in the picker has been dismissed. */
  tutorialSeen: boolean
  /** 0 is left or top, 1 right or bottom: anywhere between, as it is dragged. */
  alignX: number
  alignY: number
  /** Percent of the fitted size. */
  scalePercent: number
  keepStockTransparency: boolean
  /** Show every control, not only the few that a first banner needs. */
  advanced?: boolean
}

/** A look the user kept: the style of a banner, without its logo or flag. */
export interface SavedLook {
  id: string
  name: string
  settings: Partial<BannerSettings>
}

export interface SavedBanner {
  path: string
  folder: string
}

export interface FlagPreset {
  name: string
  path: string
}

/** A rectangle of a texture, in its own pixels: one board of a texture that packs several. */
export interface TextureRegion {
  x: number
  y: number
  width: number
  height: number
  /** Not a sign (blank or concrete), so it is left as it is unless asked. */
  plain?: boolean
  /** The whole texture is a cut-out logo: a new banner should bring its own shape. */
  cutout?: boolean
}

/** One sponsor to hide under a colour block, with an optional see-through logo on it. */
export interface CoverPatch {
  region: TextureRegion
  /** `#rrggbb`; left out, it is taken from the edge of the box. */
  color?: string
  logoPath?: string
  /** How much of the box the logo fills, 0 to 1. */
  scale: number
  /** The picture at `logoPath` is a whole banner that fills the box. */
  whole?: boolean
  /** The Studio's logo colours; left out, the logo is as drawn. */
  logoColor?: LogoColor
  /** How a whole banner fills the box; left out, it is stretched. The box only masks it. */
  fit?: FitMode
  /** Where the picture sits in the box, 0 left or top to 1 right or bottom; left out, the middle. */
  alignX?: number
  alignY?: number
}

export interface CoveredTexture {
  path: string
  width: number
  height: number
  /** The colour used for each patch, in the same order. */
  colors: string[]
  /** For each patch, whether it sat on a see-through spot, where no block is drawn. */
  cutouts: boolean[]
}

export interface RenderBannerRequest {
  bannerPath: string
  width: number
  height: number
  backdrop: string
  fit: FitMode
  placement: BannerPlacement
  logoColor: LogoColor
  logoTurn: LogoTurn
  turn: Turn
  /** 0 to 1; left out for a flat banner. */
  clothWindy?: number
  clothStyle: ClothStyle
  /** 1 as designed; more makes broader folds. */
  clothZoom: number
  /** -1 tall, 1 wide. */
  clothStretch: number
  lines: LineStyle
  linesCount: number
  /** Share of the height the lines are slid down, -0.5 to 0.5. */
  linesShift: number
  foldsOverLogo: boolean
  /** `none` leaves the plain backdrop colour. */
  pattern: PatternStyle | 'none'
  patternColor: string
  patternCells: number
  backgroundPath?: string
  backgroundFit: FitMode
  backgroundPlacement: BannerPlacement
  textureName: string
  stock?: StockSource
  /** Dress only this board; the rest of the texture stays as it is. */
  region?: TextureRegion
  /** An earlier render of the same texture to add this board to, instead of the stock. */
  basePath?: string
  /** Whether the result takes the stock's transparency over; its dirt is kept either way. */
  keepAlpha?: boolean
  /** For a cut-out texture: the banner alone on a see-through ground. */
  ownShape?: boolean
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

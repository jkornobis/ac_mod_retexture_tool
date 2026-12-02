import type { BannerSettings } from '@/types/index'

/** A named set of the settings that give a banner its style, never which logo or flag it uses. */
export interface Look {
  id: string
  name: string
  settings: Partial<BannerSettings>
}

const NO_LINES = { lines: 'none', linesCount: 48, linesShift: 0 } as const
const NO_CLOTH = { clothOn: false, clothZoom: 100, clothStretch: 0 } as const

export const LOOKS: Look[] = [
  {
    id: 'clean-white',
    name: 'Clean white',
    settings: {
      theme: 'colour',
      backdrop: '#ffffff',
      ...NO_LINES,
      ...NO_CLOTH,
      foldsOverLogo: false,
      logoColor: 'original',
    },
  },
  {
    id: 'white-satin',
    name: 'White satin',
    settings: {
      theme: 'colour',
      backdrop: '#ffffff',
      ...NO_LINES,
      clothOn: true,
      clothStyle: 'satin',
      clothWindy: 45,
      clothZoom: 100,
      clothStretch: 0,
      foldsOverLogo: true,
      logoColor: 'original',
    },
  },
  {
    id: 'night-streams',
    name: 'Night streams',
    settings: {
      theme: 'colour',
      backdrop: '#0b1530',
      lines: 'streams',
      linesCount: 60,
      linesShift: 0,
      clothOn: true,
      clothStyle: 'flutter',
      clothWindy: 35,
      clothZoom: 100,
      clothStretch: 0,
      foldsOverLogo: true,
      logoColor: 'white',
    },
  },
  {
    id: 'race-checker',
    name: 'Race checker',
    settings: {
      theme: 'pattern',
      pattern: 'checker',
      backdrop: '#ffffff',
      patternColor: '#000000',
      patternCells: 8,
      ...NO_LINES,
      clothOn: true,
      clothStyle: 'flutter',
      clothWindy: 55,
      clothZoom: 100,
      clothStretch: 0,
      foldsOverLogo: true,
      logoColor: 'original',
    },
  },
  {
    id: 'carbon-diagonal',
    name: 'Carbon diagonal',
    settings: {
      theme: 'pattern',
      pattern: 'diagonal',
      backdrop: '#1a1a1a',
      patternColor: '#2f2f2f',
      patternCells: 28,
      lines: 'ribbon',
      linesCount: 50,
      linesShift: 0,
      clothOn: true,
      clothStyle: 'diagonal',
      clothWindy: 30,
      clothZoom: 100,
      clothStretch: 0,
      foldsOverLogo: false,
      logoColor: 'white',
    },
  },
  {
    id: 'blue-silk',
    name: 'Blue silk',
    settings: {
      theme: 'colour',
      backdrop: '#0a2a5e',
      lines: 'ribbon',
      linesCount: 70,
      linesShift: 0,
      clothOn: true,
      clothStyle: 'satin',
      clothWindy: 60,
      clothZoom: 140,
      clothStretch: 0,
      foldsOverLogo: true,
      logoColor: 'white',
    },
  },
]

/** The look the current settings make, so it can be kept. */
export function lookOf(settings: BannerSettings): Partial<BannerSettings> {
  return Object.fromEntries(LOOK_KEYS.map((key) => [key, settings[key]]))
}

export type StepName = 'background' | 'flag' | 'logo' | 'cloth' | 'options'

/** The settings each step owns, so a step can be reset and can say it has been changed. */
export const STEP_KEYS: Record<StepName, (keyof BannerSettings)[]> = {
  background: [
    'theme',
    'backdrop',
    'pattern',
    'patternColor',
    'patternCells',
    'lines',
    'linesCount',
    'linesShift',
  ],
  flag: ['backgroundPath', 'flagFit', 'flagAlignX', 'flagAlignY', 'flagScalePercent'],
  logo: ['logoColor', 'logoTurn', 'fit', 'alignX', 'alignY', 'scalePercent'],
  cloth: ['clothOn', 'clothStyle', 'clothWindy', 'clothZoom', 'clothStretch', 'foldsOverLogo'],
  options: ['turn', 'keepStockTransparency'],
}

/** What a hidden step is called in the note that says it is in use. */
export const HIDDEN_LABELS: Record<StepName, string> = {
  background: 'Background',
  flag: 'Flag or picture',
  logo: 'Logo colour and placement',
  cloth: 'Fabric folds',
  options: 'Transparency and turning',
}

/** The look the settings make as they are, if any: every setting the look owns is the same. */
export function lookMatching(settings: BannerSettings, looks: Look[]): Look | undefined {
  return looks.find((look) =>
    Object.entries(look.settings).every(([key, value]) => settings[key as keyof BannerSettings] === value),
  )
}

/**
 * The steps that are changed from a fresh banner but that the user cannot see in Quick mode.
 * What a look made is not a surprise, so it is left out.
 */
export function hiddenInUse(
  settings: BannerSettings,
  defaults: BannerSettings,
  looks: Look[],
): StepName[] {
  const explained = lookMatching(settings, looks) !== undefined
  return (Object.keys(HIDDEN_LABELS) as StepName[]).filter((step) =>
    STEP_KEYS[step]
      .filter((key) => !(explained && LOOK_KEYS.includes(key)))
      .some((key) => settings[key] !== defaults[key]),
  )
}

/** The settings a look owns: the background, the cloth and the logo colour, never placement. */
export const LOOK_KEYS: (keyof BannerSettings)[] = [
  ...STEP_KEYS.background,
  ...STEP_KEYS.cloth,
  'logoColor',
]

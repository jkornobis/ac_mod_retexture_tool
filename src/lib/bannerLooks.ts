import type { BannerSettings } from '@/types/index'

/** A named set of the settings that give a banner its style, never which logo or flag it uses. */
export interface Look {
  id: string
  name: string
  settings: Partial<BannerSettings>
}

/** The settings a look owns: the background, the lines, the cloth and the logo colour. */
export const LOOK_KEYS = [
  'theme',
  'backdrop',
  'pattern',
  'patternColor',
  'patternCells',
  'lines',
  'linesCount',
  'linesShift',
  'clothOn',
  'clothStyle',
  'clothWindy',
  'clothZoom',
  'clothStretch',
  'foldsOverLogo',
  'logoColor',
] as const satisfies readonly (keyof BannerSettings)[]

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
  logo: ['logoColor', 'fit', 'alignX', 'alignY', 'scalePercent'],
  cloth: ['clothOn', 'clothStyle', 'clothWindy', 'clothZoom', 'clothStretch', 'foldsOverLogo'],
  options: ['turn', 'keepStockTransparency'],
}

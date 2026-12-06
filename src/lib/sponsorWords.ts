/** Words in a texture name that say it carries advertising. Whole words only, so "signal" is not "sign". */
export const SPONSOR_WORDS = new Set([
  'banner',
  'banners',
  'flag',
  'flags',
  'sponsor',
  'sponsors',
  'adv',
  'advert',
  'adverts',
  'advertising',
  'pub',
  'pubs',
  'bandeau',
  'bandeaux',
  'billboard',
  'billboards',
  'sign',
  'signs',
  'logo',
  'logos',
  'poster',
  'posters',
])

/** Brands that race tracks carry on their boards. A brand alone only suggests a sponsor. */
export const BRANDS = new Set([
  'audi',
  'avis',
  'bmw',
  'bosch',
  'goodyear',
  'michelin',
  'pirelli',
  'rolex',
  'toyota',
  'total',
  'shell',
  'mobil',
  'redbull',
  'heineken',
  'tissot',
  'dunlop',
  'castrol',
  'motul',
  'oreca',
  'mma',
  'crowdstrike',
])

/** Brands also found glued to another word, as in "audisport" or "toyotaracing". */
export const BRAND_PREFIXES = [
  'audis',
  'toyota',
  'bosch',
  'goodyear',
  'michelin',
  'pirelli',
  'rolex',
  'heineken',
  'castrol',
  'crowdstrike',
]

/** The start of "sponsor", also in the spelling "sponser". */
export const SPONSOR_STEM = 'spons'

/** A word ending like this is a sign, as in "lowsign", unless it is the word "design". */
export const SIGN_SUFFIX = 'sign'
export const SIGN_SUFFIX_MIN_LENGTH = 5
export const NOT_A_SIGN = 'design'

/** The last words of a name that mark a texture as a companion map of another one. */
export const COMPANION_WORDS = new Set([
  'nm',
  'n',
  'nomr',
  'nmap',
  'normalmap',
  'normals',
  'spec',
  'specular',
  'ao',
  'occlusion',
  'mask',
  'bump',
  'gloss',
])

/** A word this close to "normal" (a few letters slipped) is taken for it. */
export const NORMAL_WORD = 'normal'
export const NORMAL_TYPO_LIMIT = 2
export const NORMAL_WORD_MIN_LENGTH = 3

/** Categories whose textures are never signs, whatever their shape. */
export const NEVER_BY_SHAPE = new Set(['road', 'terrain', 'sky', 'preview'])

/** A strip this much longer than it is high is the shape of a banner. */
export const STRIP_RATIO = 6

/** A sign is mostly solid; a fence or wire mesh, with less of it drawn, is not a sponsor board. */
export const MIN_SOLID = 0.6

/** Below both of these a picture is a plain wall: little colour and no strong gap of dark and light. */
export const MIN_CHROMA = 0.08
export const MIN_CONTRAST = 0.4

/** Most of a normal map is its violet-blue, whatever it is called. */
export const NORMAL_SHARE = 0.6

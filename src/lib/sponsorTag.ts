import type { PictureMeasure } from '@/lib/opacity'
import type { Texture } from '@/types/index'

/** Words in a texture name that say it carries advertising. Whole words only, so "signal" is not "sign". */
const SPONSOR_WORDS = new Set([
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

/** Brands that race tracks carry on their boards. A brand alone is not enough on a building, which only carries its sign. */
const BRANDS = new Set([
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
const BRAND_PREFIXES = ['audis', 'toyota', 'bosch', 'goodyear', 'michelin', 'pirelli', 'rolex', 'heineken', 'castrol', 'crowdstrike']

/** A word that starts like "sponsor" (including the spelling "sponser"), or ends in "sign" as in "lowsign". */
function soundsLikeSponsor(word: string): boolean {
  return (
    word.startsWith('spons') ||
     (word.length > 4 && word.endsWith('sign') && word !== 'design')
  )
}

/** The last words of a name that mark a texture as a companion map of another one. */
const COMPANION_WORDS = new Set(['nm', 'n', 'nomr', 'nmap', 'normalmap', 'normals', 'spec', 'specular', 'ao', 'occlusion', 'mask', 'bump', 'gloss'])

/** How many letters apart two words are (insertions, deletions, swaps of one letter for another). */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    row = next
  }
  return row[b.length]
}

/** "normal", or a typo of it ("nomr", "nrml", "nornal"): starts with n, two slips at most. */
function isNormalWord(word: string): boolean {
  return word.length >= 3 && word.startsWith('n') && distance(word, 'normal') <= 2
}

/** The colour name and the closing word of a texture name, with any number after it dropped. */
function splitCompanion(texture: Texture): { base: string; word: string } | undefined {
  const match = /^(.*?)[_\-.]([a-z]+)\d*$/i.exec(stem(texture.name))
  return match ? { base: match[1], word: match[2].toLowerCase() } : undefined
}

/** Categories whose textures are never signs, whatever their shape. */
const NEVER_BY_SHAPE = new Set(['road', 'terrain', 'sky', 'preview'])

/** A sign is mostly solid; a fence or wire mesh, with less of it drawn, is not a sponsor board. */
export const MIN_SOLID = 0.6

/** Below both of these a picture is a plain wall: little colour and no strong gap of dark and light. */
const MIN_CHROMA = 0.08
const MIN_CONTRAST = 0.4

/** Most of a normal map is its violet-blue, whatever it is called. */
const NORMAL_SHARE = 0.6

/** A strip this much longer than it is high is the shape of a banner. */
const STRIP_RATIO = 6

const stem = (name: string) => name.replace(/\.[^.]+$/, '')

function words(name: string): string[] {
  return stem(name)
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** A normal, specular or similar map, which follows the colour texture it belongs to. */
export function isCompanionMap(texture: Texture): boolean {
  const split = splitCompanion(texture)
  return split !== undefined && (COMPANION_WORDS.has(split.word) || isNormalWord(split.word))
}

/** The colour texture a companion map belongs to, in the same archive. */
function baseKey(texture: Texture): string {
  const base = isCompanionMap(texture) ? (splitCompanion(texture)?.base ?? '') : stem(texture.name)
  return `${texture.kn5File ?? texture.source}|${base.toLowerCase()}`
}

/** How sure a name or shape is: a sponsor word says so; a brand or a long strip only suggests it. */
export type SponsorHint = 'strong' | 'weak'

/**
 * What a texture's name and shape suggest, with nothing else assumed: no folder layout or naming
 * habit of one track, since mods follow none in common. A weak hint needs the picture to agree.
 */
export function sponsorHint(texture: Texture): SponsorHint | undefined {
  if (isCompanionMap(texture)) return undefined
  const named = words(texture.name)
  if (named.some((w) => SPONSOR_WORDS.has(w) || soundsLikeSponsor(w))) return 'strong'
  if (named.some((w) => BRANDS.has(w) || BRAND_PREFIXES.some((brand) => w.startsWith(brand)))) return 'weak'
  const { width, height } = texture
  if (!width || !height || NEVER_BY_SHAPE.has(texture.category)) return undefined
  return Math.max(width / height, height / width) >= STRIP_RATIO ? 'weak' : undefined
}

/** Colourful or with a strong gap of dark and light: a picture that was drawn to be seen. */
const isBold = (look: PictureMeasure) => look.chroma >= MIN_CHROMA || look.contrast >= MIN_CONTRAST

/**
 * The textures that carry sponsor banners and flags, found from their name and shape. It is a tag
 * beside the category, not a category: a pit-wall sign is still a prop. A normal or specular map
 * takes the tag from its colour texture, so the pair stays together. `measured` holds what a small
 * copy of each texture showed, once read: a texture that is mostly see-through (a fence), or plain
 * grey with no strong gap of dark and light (a wall), is left out.
 */
export function sponsorIds(
  textures: Texture[],
  measured?: ReadonlyMap<string, PictureMeasure>,
): Set<string> {
  const tagged = new Set<string>()
  const bases = new Set<string>()
  for (const t of textures) {
    const hint = sponsorHint(t)
    if (!hint) continue
    const look = measured?.get(t.id)
    if (look && (look.solid < MIN_SOLID || !isBold(look) || look.normal > NORMAL_SHARE)) continue
    if (hint === 'weak' && !look) continue
    tagged.add(t.id)
    bases.add(baseKey(t))
  }
  for (const t of textures) {
    if (isCompanionMap(t) && bases.has(baseKey(t))) tagged.add(t.id)
  }
  return tagged
}

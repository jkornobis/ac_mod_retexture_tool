import { baseKey, isCompanionMap, stem } from '@/lib/companionMap'
import {
  BRAND_PREFIXES,
  BRANDS,
  MIN_CHROMA,
  MIN_CONTRAST,
  MIN_SOLID,
  NEVER_BY_SHAPE,
  NORMAL_SHARE,
  NOT_A_SIGN,
  SIGN_SUFFIX,
  SIGN_SUFFIX_MIN_LENGTH,
  SPONSOR_STEM,
  SPONSOR_WORDS,
  STRIP_RATIO,
} from '@/lib/sponsorWords'
import type { PictureMeasure, SponsorHint, Texture } from '@/types/index'

function words(name: string): string[] {
  return stem(name)
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** A word that starts like "sponsor" (even "sponser"), or ends in "sign" as in "lowsign". */
function soundsLikeSponsor(word: string): boolean {
  return (
    word.startsWith(SPONSOR_STEM) ||
    (word.length >= SIGN_SUFFIX_MIN_LENGTH && word.endsWith(SIGN_SUFFIX) && word !== NOT_A_SIGN)
  )
}

const isBrand = (word: string) =>
  BRANDS.has(word) || BRAND_PREFIXES.some((brand) => word.startsWith(brand))

/**
 * What a texture's name and shape suggest, with nothing else assumed: no folder layout or naming
 * habit of one track, since mods follow none in common. A weak hint needs the picture to agree.
 */
export function sponsorHint(texture: Texture): SponsorHint | undefined {
  if (isCompanionMap(texture)) return undefined
  const named = words(texture.name)
  if (named.some((w) => SPONSOR_WORDS.has(w) || soundsLikeSponsor(w))) return 'strong'
  if (named.some(isBrand)) return 'weak'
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
 * copy of each texture showed, once read: a texture that is mostly see-through (a fence), plain
 * grey with no strong gap of dark and light (a wall), or a normal map, is left out.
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

import {
  COMPANION_WORDS,
  NORMAL_TYPO_LIMIT,
  NORMAL_WORD,
  NORMAL_WORD_MIN_LENGTH,
} from '@/lib/sponsorWords'
import type { Texture } from '@/types/index'

export const stem = (name: string) => name.replace(/\.[^.]+$/, '')

/** How many letters apart two words are (insertions, deletions, swaps of one letter for another). */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      const swap = a[i - 1] === b[j - 1] ? 0 : 1
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + swap)
    }
    row = next
  }
  return row[b.length]
}

/** "normal", or a typo of it ("nrml", "nornal"): starts with n, a few slips at most. */
function isNormalWord(word: string): boolean {
  return (
    word.length >= NORMAL_WORD_MIN_LENGTH &&
    word.startsWith('n') &&
    distance(word, NORMAL_WORD) <= NORMAL_TYPO_LIMIT
  )
}

/** The colour name and the closing word of a texture name, with any number after it dropped. */
function splitCompanion(texture: Texture): { base: string; word: string } | undefined {
  const match = /^(.*?)[_\-.]([a-z]+)\d*$/i.exec(stem(texture.name))
  return match ? { base: match[1], word: match[2].toLowerCase() } : undefined
}

/** A normal, specular or similar map, which follows the colour texture it belongs to. */
export function isCompanionMap(texture: Texture): boolean {
  const split = splitCompanion(texture)
  return split !== undefined && (COMPANION_WORDS.has(split.word) || isNormalWord(split.word))
}

/** The colour texture a companion map belongs to, in the same archive. */
export function baseKey(texture: Texture): string {
  const base = isCompanionMap(texture) ? (splitCompanion(texture)?.base ?? '') : stem(texture.name)
  return `${texture.kn5File ?? texture.source}|${base.toLowerCase()}`
}

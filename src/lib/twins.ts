import type { Texture } from '@/types/index'

/** Textures that sit in identical copies of one kn5 (same file name, same slot, same size) share a key. */
export function twinKey(t: Texture): string {
  if (t.source !== 'kn5' || !t.kn5File) return t.id
  return `${t.kn5File}|${t.name}|${t.width}x${t.height}|${t.format}`
}

/** One texture per twin group: the first copy found stands for all of them. */
export function withoutTwins(list: Texture[]): Texture[] {
  const seen = new Set<string>()
  return list.filter((t) => {
    const key = twinKey(t)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

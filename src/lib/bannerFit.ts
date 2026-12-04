import type { FitMode } from '@/types/index'

export const STRETCH_GOOD_PERCENT = 10
export const STRETCH_MAX_PERCENT = 35

export type StretchLevel = 'good' | 'ok' | 'heavy'

/** How much a banner must be squeezed or stretched to fill a texture, as a percentage. */
export function stretchPercent(
  banner: { width: number; height: number },
  texture: { width: number; height: number },
): number {
  const ratioGap = Math.abs(
    Math.log(banner.width / banner.height / (texture.width / texture.height)),
  )
  return Math.round((Math.exp(ratioGap) - 1) * 100)
}

export function stretchLevel(percent: number): StretchLevel {
  if (percent <= STRETCH_GOOD_PERCENT) return 'good'
  return percent <= STRETCH_MAX_PERCENT ? 'ok' : 'heavy'
}

export const LEVEL_CLASS: Record<StretchLevel, string> = {
  good: 'text-emerald-600 dark:text-emerald-400',
  ok: 'text-amber-600 dark:text-amber-400',
  heavy: 'text-red-600 dark:text-red-400',
}

const PERCENT = 100

/** Share of the texture the banner cannot use when its shape is kept (empty for contain, cropped for cover). */
export function shapeGapPercent(
  banner: { width: number; height: number },
  texture: { width: number; height: number },
): number {
  const ratio = banner.width / banner.height / (texture.width / texture.height)
  return Math.round((1 - Math.min(ratio, 1 / ratio)) * PERCENT)
}

export function fitLabel(
  fit: FitMode,
  banner: { width: number; height: number },
  texture: { width: number; height: number },
): { text: string; level: StretchLevel } {
  if (fit === 'stretch') {
    const percent = stretchPercent(banner, texture)
    return {
      text: percent === 0 ? 'exact fit' : `${percent}% stretch`,
      level: stretchLevel(percent),
    }
  }
  const percent = shapeGapPercent(banner, texture)
  const word = fit === 'contain' ? 'empty' : 'cropped'
  return { text: percent === 0 ? 'exact fit' : `${percent}% ${word}`, level: stretchLevel(percent) }
}

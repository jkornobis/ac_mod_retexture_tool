/** Below this alpha a pixel counts as see-through. */
const CLEAR_ALPHA = 64
/** A picture needs this much see-through for the app's own background to show behind it. */
const CLEAR_SHARE = 0.1
const DARK_LUMA = 100
const LIGHT_LUMA = 170
/** A dark logo may carry some light parts, as long as they stay under this. */
const DARK_SHARE = 0.4
const LIGHT_PARTS = 0.4
/** A light logo is mostly light, with few dark parts. */
const LIGHT_SHARE = 0.6
const DARK_PARTS = 0.3

/** A see-through logo, by which way it leans: that decides what it can be read on. */
export type LogoTone = 'dark' | 'light' | 'mixed'

/**
 * What kind of see-through logo a picture is, or nothing when it is solid. A dark or a light one
 * would be lost on a ground of its own kind; a mixed one reads on either.
 */
export function logoTone(rgba: ArrayLike<number>): LogoTone | undefined {
  const total = rgba.length / 4
  let visible = 0
  let dark = 0
  let light = 0
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < CLEAR_ALPHA) continue
    visible += 1
    const luma = 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]
    if (luma < DARK_LUMA) dark += 1
    else if (luma > LIGHT_LUMA) light += 1
  }
  if (visible === 0 || (total - visible) / total <= CLEAR_SHARE) return undefined
  if (dark / visible >= DARK_SHARE && light / visible < LIGHT_PARTS) return 'dark'
  if (light / visible >= LIGHT_SHARE && dark / visible < DARK_PARTS) return 'light'
  return 'mixed'
}

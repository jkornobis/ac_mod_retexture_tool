import type { FitMode } from '@/types/index'

type Size = { width: number; height: number }

/**
 * The room a picture has to move in a box, per axis: what is left round it when it is kept whole
 * (positive), or how far it overflows when it fills the box (negative). A stretched picture fits
 * exactly, so it has none.
 */
export function freeSpace(
  picture: Size,
  box: Size,
  fit: FitMode,
  scale = 1,
): { x: number; y: number } {
  if (fit === 'stretch') return { x: 0, y: 0 }
  const pick = fit === 'contain' ? Math.min : Math.max
  const factor = pick(box.width / picture.width, box.height / picture.height) * scale
  return { x: box.width - picture.width * factor, y: box.height - picture.height * factor }
}

/** The position, 0 to 1, after the picture is dragged `delta` pixels, so it follows the pointer. */
export function moved(align: number, free: number, delta: number): number {
  if (Math.abs(free) < 1) return align
  return Math.min(1, Math.max(0, align + delta / free))
}

/** A box of a texture as CSS percentages, to lay it over a picture of the texture. */
export function regionStyle(region: Size & { x: number; y: number }, texture: Size) {
  return {
    left: `${(region.x / texture.width) * 100}%`,
    top: `${(region.y / texture.height) * 100}%`,
    width: `${(region.width / texture.width) * 100}%`,
    height: `${(region.height / texture.height) * 100}%`,
  }
}

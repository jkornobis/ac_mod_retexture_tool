import type { TextureRegion } from '@/types/index'

export type CutAxis = 'vertical' | 'horizontal'

/** Cuts land on this grid, so a click does not have to be pixel-exact. */
export const CUT_SNAP = 8
/** A board narrower or shorter than this is a sliver, not a board. */
export const MIN_BOARD = 16

/**
 * Cuts one board in two. A vertical cut runs top to bottom and makes a left and a right board;
 * a horizontal cut makes a top and a bottom one. `at` is a position in texture pixels, and the
 * board is left whole when the cut would leave a sliver or fall outside it.
 */
export function splitBoard(
  board: TextureRegion,
  axis: CutAxis,
  at: number,
): [TextureRegion, TextureRegion] | undefined {
  // What was known about the whole board is not known about its halves.
  const { plain: _plain, ...whole } = board
  const snapped = Math.round(at / CUT_SNAP) * CUT_SNAP
  if (axis === 'vertical') {
    const left = snapped - board.x
    if (left < MIN_BOARD || board.width - left < MIN_BOARD) return undefined
    return [
      { ...whole, width: left },
      { ...whole, x: snapped, width: board.width - left },
    ]
  }
  const top = snapped - board.y
  if (top < MIN_BOARD || board.height - top < MIN_BOARD) return undefined
  return [
    { ...whole, height: top },
    { ...whole, y: snapped, height: board.height - top },
  ]
}

/** Reading order: top to bottom, then left to right. */
export function byReadingOrder(a: TextureRegion, b: TextureRegion) {
  return a.y - b.y || a.x - b.x
}

export function sameRegion(a: TextureRegion | undefined, b: TextureRegion | undefined) {
  return !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

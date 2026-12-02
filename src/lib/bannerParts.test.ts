import { describe, expect, it } from 'vitest'
import { byReadingOrder, sameRegion, splitBoard } from './bannerParts'

const board = { x: 0, y: 0, width: 200, height: 100 }

describe('splitBoard', () => {
  it('cuts top to bottom into a left and a right board', () => {
    expect(splitBoard(board, 'vertical', 80)).toEqual([
      { x: 0, y: 0, width: 80, height: 100 },
      { x: 80, y: 0, width: 120, height: 100 },
    ])
  })

  it('cuts across into a top and a bottom board', () => {
    expect(splitBoard(board, 'horizontal', 40)).toEqual([
      { x: 0, y: 0, width: 200, height: 40 },
      { x: 0, y: 40, width: 200, height: 60 },
    ])
  })

  it('forgets that a board looked plain once it is cut', () => {
    const halves = splitBoard({ ...board, plain: true }, 'vertical', 80)

    expect(halves?.some((half) => half.plain)).toBe(false)
  })

  it('snaps the cut to the grid', () => {
    const parts = splitBoard(board, 'vertical', 83)
    expect(parts?.[0].width).toBe(80)
  })

  it('cuts a board that does not start at the corner', () => {
    const inner = { x: 100, y: 50, width: 100, height: 50 }

    expect(splitBoard(inner, 'vertical', 152)).toEqual([
      { x: 100, y: 50, width: 52, height: 50 },
      { x: 152, y: 50, width: 48, height: 50 },
    ])
  })

  it('refuses a cut that leaves a sliver or falls outside the board', () => {
    expect(splitBoard(board, 'vertical', 8)).toBeUndefined()
    expect(splitBoard(board, 'vertical', 196)).toBeUndefined()
    expect(splitBoard(board, 'horizontal', 400)).toBeUndefined()
    expect(splitBoard(board, 'vertical', 0)).toBeUndefined()
  })
})

describe('board helpers', () => {
  it('orders boards top to bottom, then left to right', () => {
    const a = { x: 100, y: 0, width: 1, height: 1 }
    const b = { x: 0, y: 0, width: 1, height: 1 }
    const c = { x: 0, y: 50, width: 1, height: 1 }

    expect([c, a, b].sort(byReadingOrder)).toEqual([b, a, c])
  })

  it('compares boards by what they cover', () => {
    expect(sameRegion(board, { ...board })).toBe(true)
    expect(sameRegion(board, { ...board, x: 1 })).toBe(false)
    expect(sameRegion(board, undefined)).toBe(false)
  })
})

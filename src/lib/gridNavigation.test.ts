import { describe, expect, it } from 'vitest'
import { nextGridIndex } from './gridNavigation'

describe('nextGridIndex', () => {
  it('moves one cell sideways and one row up or down', () => {
    expect(nextGridIndex('ArrowRight', 1, 10, 4)).toBe(2)
    expect(nextGridIndex('ArrowLeft', 1, 10, 4)).toBe(0)
    expect(nextGridIndex('ArrowDown', 1, 10, 4)).toBe(5)
    expect(nextGridIndex('ArrowUp', 5, 10, 4)).toBe(1)
  })

  it('stays put at the edges instead of wrapping', () => {
    expect(nextGridIndex('ArrowLeft', 0, 10, 4)).toBe(0)
    expect(nextGridIndex('ArrowRight', 9, 10, 4)).toBe(9)
    expect(nextGridIndex('ArrowUp', 2, 10, 4)).toBe(2)
    expect(nextGridIndex('ArrowDown', 8, 10, 4)).toBe(8)
  })

  it('jumps to the first and last cell', () => {
    expect(nextGridIndex('Home', 6, 10, 4)).toBe(0)
    expect(nextGridIndex('End', 2, 10, 4)).toBe(9)
  })

  it('ignores other keys and an empty grid', () => {
    expect(nextGridIndex('a', 3, 10, 4)).toBe(3)
    expect(nextGridIndex('ArrowRight', 0, 0, 4)).toBe(-1)
  })
})

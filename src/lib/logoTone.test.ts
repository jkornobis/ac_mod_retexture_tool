import { describe, expect, it } from 'vitest'
import { logoTone } from './logoTone'

/** A picture of 100 pixels, built from runs of one colour each. */
function picture(...runs: [number, [number, number, number, number]][]) {
  return runs.flatMap(([count, colour]) => Array.from({ length: count }, () => colour).flat())
}

const CLEAR: [number, number, number, number] = [0, 0, 0, 0]
const BLACK: [number, number, number, number] = [0, 0, 0, 255]
const WHITE: [number, number, number, number] = [255, 255, 255, 255]
/** Neither dark nor light. */
const ORANGE: [number, number, number, number] = [220, 120, 40, 255]

describe('logoTone', () => {
  it('finds a black logo on a see-through ground, even with a touch of colour', () => {
    expect(logoTone(picture([60, CLEAR], [40, BLACK]))).toBe('dark')
    expect(logoTone(picture([50, CLEAR], [35, BLACK], [15, ORANGE]))).toBe('dark')
  })

  it('finds a white logo on a see-through ground, even with a touch of colour', () => {
    expect(logoTone(picture([60, CLEAR], [40, WHITE]))).toBe('light')
    expect(logoTone(picture([50, CLEAR], [35, WHITE], [15, ORANGE]))).toBe('light')
  })

  it('calls a see-through logo that reads on either ground mixed', () => {
    expect(logoTone(picture([40, CLEAR], [30, BLACK], [30, WHITE]))).toBe('mixed')
    expect(logoTone(picture([40, CLEAR], [60, ORANGE]))).toBe('mixed')
  })

  it('leaves a solid picture alone, since it brings its own ground', () => {
    expect(logoTone(picture([100, BLACK]))).toBeUndefined()
    expect(logoTone(picture([100, WHITE]))).toBeUndefined()
  })

  it('has nothing to say about an empty picture', () => {
    expect(logoTone(picture([100, CLEAR]))).toBeUndefined()
    expect(logoTone([])).toBeUndefined()
  })
})

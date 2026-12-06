import { describe, expect, it } from 'vitest'
import { measurePixels } from './opacity'

/** Red, green, blue and alpha for each pixel, one after the other. */
const pixels = (...list: number[][]) => Uint8ClampedArray.from(list.flat())

describe('measurePixels', () => {
  it('says a picture with nothing drawn is empty', () => {
    expect(measurePixels(pixels([10, 10, 10, 0], [10, 10, 10, 0]))).toEqual({
      solid: 0,
      chroma: 0,
      contrast: 0,
      normal: 0,
    })
    expect(measurePixels(pixels())).toEqual({ solid: 0, chroma: 0, contrast: 0, normal: 0 })
  })

  it('counts the share that is drawn, so a fence with holes reads as mostly empty', () => {
    const fence = pixels([200, 0, 0, 255], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0])

    expect(measurePixels(fence).solid).toBeCloseTo(0.25)
  })

  it('reads a bold flag as colourful and a plain wall as grey and flat', () => {
    const flag = measurePixels(pixels([255, 0, 0, 255], [0, 0, 255, 255], [255, 255, 0, 255]))
    const wall = measurePixels(pixels([120, 120, 120, 255], [125, 125, 125, 255], [118, 118, 118, 255]))

    expect(flag.chroma).toBeGreaterThan(0.5)
    expect(flag.contrast).toBeGreaterThan(0.3)
    expect(wall.chroma).toBe(0)
    expect(wall.contrast).toBeLessThan(0.1)
  })

  it('recognises the violet-blue of a normal map', () => {
    const relief = pixels([128, 128, 255, 255], [130, 126, 250, 255], [120, 135, 245, 255])
    const picture = pixels([255, 0, 0, 255], [0, 200, 0, 255], [10, 10, 10, 255])

    expect(measurePixels(relief).normal).toBe(1)
    expect(measurePixels(picture).normal).toBe(0)
  })
})

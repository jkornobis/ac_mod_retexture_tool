import { describe, expect, it } from 'vitest'
import {
  fitLabel,
  STRETCH_GOOD_PERCENT,
  STRETCH_MAX_PERCENT,
  shapeGapPercent,
  stretchLevel,
  stretchPercent,
} from './bannerFit'

const texture = { width: 1024, height: 256 }

describe('stretchPercent', () => {
  it('is 0 when the shapes match, whatever the scale', () => {
    expect(stretchPercent({ width: 2048, height: 512 }, texture)).toBe(0)
  })

  it('is symmetric: too wide and too tall by the same factor cost the same', () => {
    const wider = stretchPercent({ width: 1536, height: 256 }, texture)
    const narrower = stretchPercent({ width: 683, height: 256 }, texture)
    expect(wider).toBe(50)
    expect(narrower).toBe(50)
  })
})

describe('stretchLevel', () => {
  it('grades the boundaries', () => {
    expect(stretchLevel(STRETCH_GOOD_PERCENT)).toBe('good')
    expect(stretchLevel(STRETCH_GOOD_PERCENT + 1)).toBe('ok')
    expect(stretchLevel(STRETCH_MAX_PERCENT)).toBe('ok')
    expect(stretchLevel(STRETCH_MAX_PERCENT + 1)).toBe('heavy')
  })
})

describe('shapeGapPercent', () => {
  it('is 0 for the same shape and grows as the shapes differ', () => {
    expect(shapeGapPercent({ width: 2048, height: 512 }, texture)).toBe(0)
    expect(shapeGapPercent({ width: 512, height: 512 }, texture)).toBe(75)
  })

  it('is the same whichever way the banner is off', () => {
    const tooTall = shapeGapPercent({ width: 2048, height: 1024 }, texture)
    const tooWide = shapeGapPercent({ width: 2048, height: 256 }, texture)
    expect(tooTall).toBe(50)
    expect(tooWide).toBe(50)
  })
})

describe('fitLabel', () => {
  const square = { width: 512, height: 512 }

  it('says exact fit when nothing is lost', () => {
    expect(fitLabel('stretch', { width: 2048, height: 512 }, texture)).toEqual({
      text: 'exact fit',
      level: 'good',
    })
    expect(fitLabel('contain', { width: 2048, height: 512 }, texture).text).toBe('exact fit')
    expect(fitLabel('cover', { width: 2048, height: 512 }, texture).text).toBe('exact fit')
  })

  it('names what each mode costs', () => {
    expect(fitLabel('stretch', square, texture)).toEqual({ text: '300% stretch', level: 'heavy' })
    expect(fitLabel('contain', square, texture)).toEqual({ text: '75% empty', level: 'heavy' })
    expect(fitLabel('cover', square, texture)).toEqual({ text: '75% cropped', level: 'heavy' })
  })
})

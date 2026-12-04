import { describe, expect, it } from 'vitest'
import { freeSpace, moved } from './bannerPan'

describe('bannerPan', () => {
  it('has no room to move when stretched', () => {
    expect(freeSpace({ width: 400, height: 100 }, { width: 200, height: 200 }, 'stretch')).toEqual({ x: 0, y: 0 })
  })

  it('has spare room when kept whole and overflow when it fills the box', () => {
    const banner = { width: 400, height: 100 }
    const box = { width: 200, height: 200 }
    expect(freeSpace(banner, box, 'contain')).toEqual({ x: 0, y: 150 })
    expect(freeSpace(banner, box, 'cover')).toEqual({ x: -600, y: 0 })
    expect(freeSpace(banner, box, 'cover', 2).x).toBe(-1400)
  })

  it('follows the pointer and stays between the edges', () => {
    expect(moved(0.5, -600, 60)).toBeCloseTo(0.4)
    expect(moved(0.5, 150, 30)).toBeCloseTo(0.7)
    expect(moved(0.1, -600, 600)).toBe(0)
    expect(moved(0.5, 0, 50)).toBe(0.5)
  })
})

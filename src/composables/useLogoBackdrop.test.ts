import { afterEach, describe, expect, it, vi } from 'vitest'
import { useLogoBackdrop } from './useLogoBackdrop'

/** An image that loads at once, since jsdom does not load pictures. */
class LoadingImage {
  static asked: string[] = []
  onload: () => void = () => {}
  set src(url: string) {
    LoadingImage.asked.push(url)
    this.onload()
  }
}

/** A canvas that reports every picture whose address says "black" as a black see-through logo. */
function stubCanvas() {
  let drawn = ''
  vi.stubGlobal('Image', LoadingImage)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        drawImage: () => {
          drawn = LoadingImage.asked.at(-1) ?? ''
        },
        getImageData: () => ({
          data: drawn.includes('black') ? [0, 0, 0, 0, 0, 0, 0, 255] : [0, 0, 0, 0, 255, 255, 255, 255],
        }),
      }) as unknown as CanvasRenderingContext2D,
  )
}

const settle = () => new Promise((r) => setTimeout(r, 0))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useLogoBackdrop', () => {
  it('puts a ground of the opposite kind behind a logo, and judges each picture once', async () => {
    stubCanvas()
    const { backdropFor } = useLogoBackdrop()

    expect(backdropFor('data:black')).toBe('')
    expect(backdropFor('data:black')).toBe('')
    expect(backdropFor('data:white')).toBe('')
    await settle()

    expect(backdropFor('data:black')).toBe('logo-on-light')
    expect(backdropFor('data:white')).toBe('logo-on-dark')
    expect(LoadingImage.asked).toEqual(['data:black', 'data:white'])
  })

  it('has nothing to add before a picture is there', () => {
    expect(useLogoBackdrop().backdropFor(undefined)).toBe('')
  })
})

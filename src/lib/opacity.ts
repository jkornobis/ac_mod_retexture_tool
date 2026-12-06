import type { PictureMeasure } from '@/types/index'

const SAMPLE = 64
const BYTES_PER_PIXEL = 4
const ALPHA_OFFSET = 3
const CHANNEL_MAX = 255
/** A pixel this solid counts as drawn; below it the texture shows through. */
const SOLID = 200

/** The weights of red, green and blue in how bright a colour looks. */
const LUMA = { red: 0.299, green: 0.587, blue: 0.114 }
/** The dark and light ends of a picture, leaving out the 5% at each extreme. */
const DARK_END = 0.05
const LIGHT_END = 0.95

/** The violet-blue of a normal map: strong blue, middling red and green, blue well above both. */
const NORMAL_BLUE_MIN = 190
const NORMAL_RED_GREEN = { min: 70, max: 190 }
const NORMAL_BLUE_LEAD = 50

const isNormalColour = (r: number, g: number, b: number) =>
  b > NORMAL_BLUE_MIN &&
  r > NORMAL_RED_GREEN.min &&
  r < NORMAL_RED_GREEN.max &&
  g > NORMAL_RED_GREEN.min &&
  g < NORMAL_RED_GREEN.max &&
  b - r > NORMAL_BLUE_LEAD &&
  b - g > NORMAL_BLUE_LEAD

/**
 * Reads a small copy of a picture. A banner or a flag is solid and bold; a fence or a wire mesh is
 * mostly see-through, and a concrete wall is plain grey without a strong gap between dark and light.
 * Undefined where the picture cannot be read.
 */
export async function measurePicture(url: string): Promise<PictureMeasure | undefined> {
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = SAMPLE
    canvas.height = SAMPLE
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return undefined
    context.drawImage(image, 0, 0, SAMPLE, SAMPLE)
    return measurePixels(context.getImageData(0, 0, SAMPLE, SAMPLE).data)
  } catch {
    return undefined
  }
}

/** What the pixels (red, green, blue, alpha in turn) say, once they are read. */
export function measurePixels(data: ArrayLike<number>): PictureMeasure {
  const lights: number[] = []
  let chroma = 0
  let normal = 0
  for (let i = 0; i < data.length; i += BYTES_PER_PIXEL) {
    if (data[i + ALPHA_OFFSET] < SOLID) continue
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    chroma += Math.max(r, g, b) - Math.min(r, g, b)
    if (isNormalColour(r, g, b)) normal++
    lights.push(LUMA.red * r + LUMA.green * g + LUMA.blue * b)
  }
  const total = data.length / BYTES_PER_PIXEL
  if (lights.length === 0 || total === 0) return { solid: 0, chroma: 0, contrast: 0, normal: 0 }
  lights.sort((a, b) => a - b)
  const at = (share: number) => lights[Math.min(lights.length - 1, Math.floor(share * lights.length))]
  return {
    solid: lights.length / total,
    chroma: chroma / lights.length / CHANNEL_MAX,
    contrast: (at(LIGHT_END) - at(DARK_END)) / CHANNEL_MAX,
    normal: normal / lights.length,
  }
}

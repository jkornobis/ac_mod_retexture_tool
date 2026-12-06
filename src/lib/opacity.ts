const SAMPLE = 64
/** A pixel this solid counts as drawn; below it the texture shows through. */
const SOLID = 200

/** What a small copy of a picture says about it. All between 0 and 1. */
export interface PictureMeasure {
  /** The share that is drawn, not see-through. */
  solid: number
  /** How colourful the drawn part is, on average. */
  chroma: number
  /** The gap between its dark and light ends, ignoring the extremes. */
  contrast: number
  /** The share that has the violet-blue of a normal map (a surface relief, not a picture). */
  normal: number
}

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
    const { data } = context.getImageData(0, 0, SAMPLE, SAMPLE)
    const lights: number[] = []
    let chroma = 0
    let normal = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < SOLID) continue
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
      chroma += Math.max(r, g, b) - Math.min(r, g, b)
      if (b > 190 && r > 70 && r < 190 && g > 70 && g < 190 && b - r > 50 && b - g > 50) normal++
      lights.push(0.299 * r + 0.587 * g + 0.114 * b)
    }
    if (lights.length === 0) return { solid: 0, chroma: 0, contrast: 0, normal: 0 }
    lights.sort((a, b) => a - b)
    const at = (share: number) => lights[Math.min(lights.length - 1, Math.floor(share * lights.length))]
    return {
      solid: lights.length / (SAMPLE * SAMPLE),
      chroma: chroma / lights.length / 255,
      contrast: (at(0.95) - at(0.05)) / 255,
      normal: normal / lights.length,
    }
  } catch {
    return undefined
  }
}

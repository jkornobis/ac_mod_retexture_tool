import { reactive } from 'vue'
import { type LogoTone, logoTone } from '@/lib/logoTone'

/** The picture is shrunk to this size before it is judged. */
const SAMPLE = 64

/**
 * Every see-through logo sits on a checkerboard, which says "nothing here": a light one under a
 * dark logo, a dark one under a light logo, and the theme's own under the rest.
 */
const BACKDROPS: Record<LogoTone, string> = {
  dark: 'logo-on-light',
  light: 'logo-on-dark',
  mixed: 'checkerboard',
}

// What each picture needs, kept so a logo shown in several lists is judged once.
const classes = reactive(new Map<string, string>())

function measure(url: string) {
  const image = new Image()
  image.onload = () => {
    const canvas = document.createElement('canvas')
    canvas.width = SAMPLE
    canvas.height = SAMPLE
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(image, 0, 0, SAMPLE, SAMPLE)
    const tone = logoTone(context.getImageData(0, 0, SAMPLE, SAMPLE).data)
    if (tone) classes.set(url, BACKDROPS[tone])
  }
  image.src = url
}

/** The class that goes behind a logo so it can be read, in either theme. */
export function useLogoBackdrop() {
  function backdropFor(url: string | undefined): string {
    if (!url) return ''
    const known = classes.get(url)
    if (known === undefined) {
      // Noted as asked before it is known, so it is only measured once.
      queueMicrotask(() => {
        if (classes.has(url)) return
        classes.set(url, '')
        measure(url)
      })
      return ''
    }
    return known
  }

  return { backdropFor }
}

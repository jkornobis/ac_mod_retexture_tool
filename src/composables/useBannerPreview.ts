import { type Ref, ref, watch } from 'vue'
import { SHARP_PREVIEW } from '@/lib/previewSize'
import { previewReplacementImage } from '@/lib/tauri'
import type { BannerEntry, BannerSettings, RenderedBanner, Texture } from '@/types/index'
import { useBannerLibrary } from './useBannerLibrary'

/** A missing flag file reaches us as an operating-system message; say what it means instead. */
function friendlyError(err: unknown, flagPath: string | null | undefined): string {
  const text = String(err)
  if (flagPath && /introuvable|not found|cannot find|no such file|os error 2/i.test(text)) {
    return 'The flag or image could not be found. It may have been moved: remove it, or choose it again.'
  }
  return text
}

/**
 * Renders the picked banner onto the texture so it can be judged before it is applied.
 * One render runs at a time and the newest options win: changes made while it runs wait, then a
 * single render with the latest options follows. A failed render keeps the last good picture on
 * screen, with the error beside it, but can no longer be applied.
 */
export function useBannerPreview(
  texture: Ref<Texture | undefined>,
  modPath: Ref<string>,
  look?: Ref<BannerSettings>,
) {
  const { settings, part, cutoutId, keepShape, render } = useBannerLibrary()

  const selected = ref<BannerEntry | undefined>(undefined)
  const rendered = ref<RenderedBanner | undefined>(undefined)
  const previewUrl = ref<string | undefined>(undefined)
  const isRendering = ref(false)
  const error = ref<string | undefined>(undefined)
  let latestRequest = 0
  let isRunning = false
  let hasNewer = false

  function clear() {
    selected.value = undefined
    rendered.value = undefined
    previewUrl.value = undefined
    error.value = undefined
    latestRequest += 1
  }

  async function renderLatest() {
    const tex = texture.value
    const banner = selected.value
    if (!tex || !banner) return
    const request = latestRequest
    error.value = undefined
    try {
      const result = await render(tex, banner, modPath.value, look?.value)
      if (request !== latestRequest) return
      const url = await previewReplacementImage(result.path, SHARP_PREVIEW)
      if (request !== latestRequest) return
      rendered.value = result
      previewUrl.value = url
    } catch (err) {
      if (request !== latestRequest) return
      rendered.value = undefined
      error.value = friendlyError(err, (look ?? settings).value.backgroundPath)
    }
  }

  async function refresh() {
    if (!texture.value || !selected.value) return
    latestRequest += 1
    if (isRunning) {
      hasNewer = true
      return
    }
    isRunning = true
    isRendering.value = true
    try {
      do {
        hasNewer = false
        await renderLatest()
      } while (hasNewer)
    } finally {
      isRunning = false
      isRendering.value = false
    }
  }

  // With a look of its own, the Studio's options do not change this picture.
  watch([selected, look ?? settings, part, cutoutId, keepShape], refresh, { deep: true })
  watch(texture, clear)

  return { selected, rendered, previewUrl, isRendering, error, clear }
}

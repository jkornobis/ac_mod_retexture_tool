import { type Ref, ref, watch } from 'vue'
import { previewReplacementImage } from '@/lib/tauri'
import type { BannerEntry, RenderedBanner, Texture } from '@/types/index'
import { useBannerLibrary } from './useBannerLibrary'

/**
 * Renders the picked banner onto the texture so it can be judged before it is applied.
 * Only the newest request may update the preview, because options can change mid-render.
 */
export function useBannerPreview(texture: Ref<Texture | undefined>, modPath: Ref<string>) {
  const { settings, render } = useBannerLibrary()

  const selected = ref<BannerEntry | undefined>(undefined)
  const rendered = ref<RenderedBanner | undefined>(undefined)
  const previewUrl = ref<string | undefined>(undefined)
  const isRendering = ref(false)
  const error = ref<string | undefined>(undefined)
  let latestRequest = 0

  function clear() {
    selected.value = undefined
    rendered.value = undefined
    previewUrl.value = undefined
    error.value = undefined
    latestRequest += 1
  }

  async function refresh() {
    const tex = texture.value
    const banner = selected.value
    if (!tex || !banner) return
    const request = ++latestRequest
    isRendering.value = true
    error.value = undefined
    try {
      const result = await render(tex, banner, modPath.value)
      const url = await previewReplacementImage(result.path)
      if (request !== latestRequest) return
      rendered.value = result
      previewUrl.value = url
    } catch (err) {
      if (request !== latestRequest) return
      rendered.value = undefined
      previewUrl.value = undefined
      error.value = String(err)
    } finally {
      if (request === latestRequest) isRendering.value = false
    }
  }

  watch([selected, settings], refresh, { deep: true })
  watch(texture, clear)

  return { selected, rendered, previewUrl, isRendering, error, clear }
}

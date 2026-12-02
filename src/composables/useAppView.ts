import { ref } from 'vue'

export type AppView = 'textures' | 'library'
export type LibraryPage = 'grid' | 'studio'

/** A visit to the Studio to make a banner for one texture, and what came of it. */
export interface StudioTrip {
  textureId: string
  textureName: string
  width: number
  height: number
  savedPath?: string
}

// Which of the app's two main tabs is showing, and where inside the Banner Library the user is.
// Shared so a link deep in the textures workspace ("Make a new banner") can reach the Studio.
const view = ref<AppView>('textures')
const libraryPage = ref<LibraryPage>('grid')

/** The trip under way, if the Studio was opened from a texture. */
const trip = ref<StudioTrip | undefined>(undefined)
/** Set when the user comes back, so the texture can be reopened with what was made. */
const comingBack = ref<StudioTrip | undefined>(undefined)

/** The banner just saved in the Studio, to be pointed out in the library. */
const justSaved = ref<string | undefined>(undefined)

function show(next: AppView, page: LibraryPage = 'grid') {
  justSaved.value = undefined
  // Going to the library or starting a plain new banner leaves any trip behind.
  if (next === 'library') trip.value = undefined
  view.value = next
  libraryPage.value = page
}

export function useAppView() {
  return {
    view,
    libraryPage,
    showTextures: () => show('textures'),
    /** The grid of banners. */
    showLibrary: () => show('library'),
    /** The Studio, one level inside the library. */
    showStudio: () => show('library', 'studio'),
    trip,
    comingBack,
    justSaved,
    makeBannerFor(next: StudioTrip) {
      show('library', 'studio')
      trip.value = next
    },
    returnToTexture() {
      comingBack.value = trip.value
      trip.value = undefined
      show('textures')
    },
    /** A saved banner ends the visit to the Studio: back to the texture, or to the library. */
    finishSave(path: string) {
      if (trip.value) {
        comingBack.value = { ...trip.value, savedPath: path }
        trip.value = undefined
        show('textures')
        return
      }
      show('library')
      justSaved.value = path
    },
  }
}

export function resetAppView() {
  trip.value = undefined
  comingBack.value = undefined
  show('textures')
}

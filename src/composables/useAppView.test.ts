import { beforeEach, describe, expect, it } from 'vitest'
import { resetAppView, useAppView } from './useAppView'

beforeEach(() => resetAppView())

describe('useAppView', () => {
  it('starts on the textures tab', () => {
    expect(useAppView().view.value).toBe('textures')
  })

  it('moves between the two tabs, from anywhere in the app', () => {
    const a = useAppView()
    const b = useAppView()

    a.showLibrary()
    expect(b.view.value).toBe('library')
    expect(b.libraryPage.value).toBe('grid')

    b.showTextures()
    expect(a.view.value).toBe('textures')
  })

  it('keeps the Studio inside the library, and the library opens on its grid', () => {
    const app = useAppView()

    app.showStudio()
    expect([app.view.value, app.libraryPage.value]).toEqual(['library', 'studio'])

    app.showLibrary()
    expect([app.view.value, app.libraryPage.value]).toEqual(['library', 'grid'])
  })
})

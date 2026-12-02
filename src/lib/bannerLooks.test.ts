import { describe, expect, it } from 'vitest'
import { DEFAULT_BANNER_SETTINGS } from './bannerLibraryStore'
import { hiddenInUse, LOOK_KEYS, LOOKS, lookMatching, lookOf, STEP_KEYS } from './bannerLooks'

// Settings that belong to no step: they are bookkeeping, not part of how a banner looks.
const BOOKKEEPING = ['tutorialSeen', 'lastLogoId', 'advanced']

describe('banner settings layers', () => {
  it('give every setting to exactly one step, so reset and looks cannot miss a new one', () => {
    const owned = Object.values(STEP_KEYS).flat()

    expect(new Set(owned).size).toBe(owned.length)
    const all = Object.keys(DEFAULT_BANNER_SETTINGS).sort()
    expect([...owned, ...BOOKKEEPING].sort()).toEqual(all)
  })

  it('keep a look to the style settings, never the logo, flag or placement', () => {
    const ownedByLooks = new Set<string>(LOOK_KEYS)

    for (const key of [...STEP_KEYS.flag, 'fit', 'alignX', 'alignY', 'scalePercent', 'turn']) {
      expect(ownedByLooks.has(key)).toBe(false)
    }
    for (const look of LOOKS) {
      for (const key of Object.keys(look.settings)) expect(ownedByLooks.has(key)).toBe(true)
    }
  })

  it('read a look from the current settings', () => {
    const look = lookOf({ ...DEFAULT_BANNER_SETTINGS, backdrop: '#123456' })

    expect(look.backdrop).toBe('#123456')
    expect(Object.keys(look).sort()).toEqual([...LOOK_KEYS].sort())
  })
})

describe('what Quick mode hides', () => {
  const fresh = DEFAULT_BANNER_SETTINGS

  it('has nothing to report for a fresh banner', () => {
    expect(hiddenInUse(fresh, fresh, LOOKS)).toEqual([])
  })

  it('does not report what a look made, since the look is on screen', () => {
    const satin = LOOKS.find((look) => look.id === 'white-satin')
    const withLook = { ...fresh, ...satin?.settings }

    expect(lookMatching(withLook, LOOKS)?.id).toBe('white-satin')
    expect(hiddenInUse(withLook, fresh, LOOKS)).toEqual([])
  })

  it('reports a change the look did not make', () => {
    const satin = LOOKS.find((look) => look.id === 'white-satin')
    const tweaked = { ...fresh, ...satin?.settings, scalePercent: 60, backgroundPath: '/f.png' }

    expect(hiddenInUse(tweaked, fresh, LOOKS)).toEqual(['flag', 'logo'])
  })

  it('reports a change made without any look', () => {
    expect(hiddenInUse({ ...fresh, linesCount: 70 }, fresh, LOOKS)).toEqual(['background'])
    expect(lookMatching({ ...fresh, linesCount: 70 }, LOOKS)).toBeUndefined()
  })
})

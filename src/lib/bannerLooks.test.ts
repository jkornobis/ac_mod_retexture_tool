import { describe, expect, it } from 'vitest'
import { DEFAULT_BANNER_SETTINGS } from './bannerLibraryStore'
import { LOOK_KEYS, LOOKS, lookOf, STEP_KEYS } from './bannerLooks'

// Settings that belong to no step: they are bookkeeping, not part of how a banner looks.
const BOOKKEEPING = ['tutorialSeen', 'lastLogoId']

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

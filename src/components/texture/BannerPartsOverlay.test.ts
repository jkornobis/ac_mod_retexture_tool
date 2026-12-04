import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BannerPartsOverlay from './BannerPartsOverlay.vue'

const top = { x: 0, y: 0, width: 512, height: 64 }
const bottom = { x: 0, y: 64, width: 512, height: 64, plain: true }

function overlay(over: Record<string, unknown> = {}) {
  return mount(BannerPartsOverlay, {
    props: { size: { width: 512, height: 128 }, boards: [top, bottom], selected: top, mode: 'choose', ...over },
  })
}

describe('BannerPartsOverlay', () => {
  it('draws the chosen part firmly and lets the picture under it take the drag', () => {
    const parts = overlay().findAll('.part-outline')

    expect(parts[0].classes()).toContain('part-chosen')
    expect(parts[0].classes()).toContain('pointer-events-none')
    expect(parts[1].classes()).toContain('part-left')
    expect(parts[1].text()).toBe('–')
  })

  it('chooses another part on a click', async () => {
    const wrapper = overlay()

    await wrapper.findAll('.part-outline')[1].trigger('click')

    expect(wrapper.emitted('select')?.[0]).toEqual([bottom])
  })

  it('marks a kept part with a tick', () => {
    const parts = overlay({ kept: [bottom] }).findAll('.part-outline')

    expect(parts[1].classes()).toContain('part-kept')
    expect(parts[1].text()).toBe('✓')
  })
})

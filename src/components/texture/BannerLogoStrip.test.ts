import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { BannerEntry, Texture } from '@/types/index'
import BannerLogoStrip from './BannerLogoStrip.vue'

const wide: BannerEntry = { id: 'w', name: 'wide', path: '/l/w.png', width: 400, height: 100 }
const square: BannerEntry = { id: 's', name: 'sq', path: '/l/s.png', width: 100, height: 100 }
const texture = { id: 't', name: 'b.dds', width: 512, height: 128 } as Texture

function mountStrip(banners: BannerEntry[], selectedId?: string) {
  return mount(BannerLogoStrip, {
    props: { banners, thumbnails: { w: 'data:w' }, selectedId, texture, fit: 'stretch' },
  })
}

describe('BannerLogoStrip', () => {
  it('lists every logo in a row, the chosen one marked', () => {
    const wrapper = mountStrip([wide, square], 's')

    const buttons = wrapper.findAll('button')
    expect(buttons.map((b) => b.attributes('aria-label'))).toEqual(['wide', 'sq'])
    expect(buttons.map((b) => b.attributes('aria-pressed'))).toEqual(['false', 'true'])
    expect(wrapper.get('img').attributes('src')).toBe('data:w')
  })

  it('says what a logo costs on this texture when hovered', () => {
    const wrapper = mountStrip([wide, square])

    expect(wrapper.findAll('button')[0].attributes('title')).toContain('exact fit')
  })

  it('asks for the logo that was clicked', async () => {
    const wrapper = mountStrip([wide, square])

    await wrapper.findAll('button')[1].trigger('click')

    expect(wrapper.emitted('select')?.[0]).toEqual([square])
  })

  it('has nothing to swap between when there is one logo or none', () => {
    expect(mountStrip([wide]).find('button').exists()).toBe(false)
    expect(mountStrip([]).find('button').exists()).toBe(false)
  })
})

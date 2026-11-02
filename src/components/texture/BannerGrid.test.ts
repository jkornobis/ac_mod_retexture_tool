import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { BannerEntry, Texture } from '@/types/index'
import BannerGrid from './BannerGrid.vue'

const texture = { id: 't', name: 'b.dds', width: 400, height: 100 } as Texture

const banners: BannerEntry[] = Array.from({ length: 6 }, (_, i) => ({
  id: `b${i}`,
  name: `banner ${i}`,
  path: `/lib/b${i}.png`,
  width: 400,
  height: 100 + i * 100,
}))

function mountGrid(props: Partial<InstanceType<typeof BannerGrid>['$props']> = {}) {
  return mount(BannerGrid, {
    attachTo: document.body,
    props: {
      banners,
      thumbnails: { b0: 'data:b0' },
      texture,
      fit: 'stretch',
      ...props,
    },
  })
}

describe('BannerGrid', () => {
  it('shows each banner with its cost and its thumbnail when it has one', () => {
    const wrapper = mountGrid()

    expect(wrapper.findAll('button')).toHaveLength(6)
    expect(wrapper.text()).toContain('banner 0')
    expect(wrapper.text()).toContain('exact fit')
    expect(wrapper.findAll('img')).toHaveLength(1)
    wrapper.unmount()
  })

  it('marks the selected banner and emits a selection on click', async () => {
    const wrapper = mountGrid({ selectedId: 'b2' })

    expect(wrapper.findAll('button')[2].attributes('aria-pressed')).toBe('true')
    await wrapper.findAll('button')[3].trigger('click')

    expect(wrapper.emitted('select')?.[0]).toEqual([banners[3]])
    wrapper.unmount()
  })

  it('moves focus with the arrow keys', async () => {
    const wrapper = mountGrid()
    const cards = wrapper.findAll('button')
    ;(cards[0].element as HTMLButtonElement).focus()

    await cards[0].trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(cards[1].element)

    await cards[1].trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(cards[5].element)

    await cards[5].trigger('keydown', { key: 'Home' })
    expect(document.activeElement).toBe(cards[0].element)
    wrapper.unmount()
  })

  it('keeps focus in place at the edge', async () => {
    const wrapper = mountGrid()
    const cards = wrapper.findAll('button')
    ;(cards[0].element as HTMLButtonElement).focus()

    await cards[0].trigger('keydown', { key: 'ArrowLeft' })

    expect(document.activeElement).toBe(cards[0].element)
    wrapper.unmount()
  })
})

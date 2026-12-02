import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Texture } from '@/types/index'
import BannerParts from './BannerParts.vue'

const texture = { id: 't', name: 'sheet.dds', width: 512, height: 192, previewUrl: 'data:x' } as Texture
const first = { x: 0, y: 0, width: 512, height: 64 }
const second = { x: 0, y: 64, width: 512, height: 64 }
const third = { x: 0, y: 128, width: 512, height: 64 }
const boards = [first, second, third]

type Props = { selected?: typeof first; kept?: (typeof first)[]; canKeep?: boolean }

function mountParts(props: Props = {}) {
  return mount(BannerParts, { props: { texture, boards, canKeep: true, ...props } })
}

const button = (wrapper: ReturnType<typeof mountParts>, text: string) =>
  wrapper.findAll('button').find((b) => b.text() === text)

describe('BannerParts stepper', () => {
  it('says which part it is on and how many there are', () => {
    const wrapper = mountParts({ selected: second })

    expect(wrapper.text()).toContain('Part 2 of 3')
    expect(wrapper.text()).toContain('0 of 3 kept')
  })

  it('shows one step per part, the current one marked and the kept ones ticked', () => {
    const wrapper = mountParts({ selected: second, kept: [first] })

    const steps = wrapper.findAll('.parts-step')
    expect(steps.map((s) => s.text())).toEqual(['✓', '2', '3'])
    expect(steps.map((s) => s.attributes('aria-pressed'))).toEqual(['false', 'true', 'false'])
    expect(wrapper.text()).toContain('1 of 3 kept')
  })

  it('goes back and skips ahead without keeping anything', async () => {
    const wrapper = mountParts({ selected: second })

    await button(wrapper, 'Back')?.trigger('click')
    await button(wrapper, 'Skip')?.trigger('click')

    expect(wrapper.emitted('select')).toEqual([[first], [third]])
    expect(wrapper.emitted('keep')).toBeUndefined()
  })

  it('cannot go back from the first part or skip past the last', () => {
    const atStart = mountParts({ selected: first })
    const atEnd = mountParts({ selected: third })

    expect(button(atStart, 'Back')?.attributes('disabled')).toBeDefined()
    expect(button(atEnd, 'Skip')?.attributes('disabled')).toBeDefined()
  })

  it('keeps the part and moves on, and says so on the last one', async () => {
    const wrapper = mountParts({ selected: first })
    await button(wrapper, 'Keep and next')?.trigger('click')
    expect(wrapper.emitted('keep')).toHaveLength(1)

    const last = mountParts({ selected: third })
    expect(button(last, 'Keep this part')).toBeDefined()
    expect(button(last, 'Keep and next')).toBeUndefined()
  })

  it('cannot keep a part that is still being drawn', () => {
    const wrapper = mountParts({ selected: first, canKeep: false })

    expect(button(wrapper, 'Keep and next')?.attributes('disabled')).toBeDefined()
  })

  it('tells the user when every part is kept', () => {
    const wrapper = mountParts({ selected: third, kept: boards })

    expect(wrapper.text()).toContain('All parts are kept. Press Use this banner')
  })

  it('jumps to any part from its step', async () => {
    const wrapper = mountParts({ selected: first })

    await wrapper.findAll('.parts-step')[2].trigger('click')

    expect(wrapper.emitted('select')).toEqual([[third]])
  })
})

describe('BannerParts plain parts', () => {
  const concrete = { ...third, plain: true }
  const mount3 = (props: Props = {}) =>
    mount(BannerParts, {
      props: { texture, boards: [first, second, concrete], canKeep: true, ...props },
    })

  it('starts a plain part as left alone and asks only for the signs', () => {
    const wrapper = mount3({ selected: first })

    expect(wrapper.text()).toContain('0 of 2 kept')
    expect(wrapper.findAll('.parts-step').map((s) => s.text())).toEqual(['1', '2', '–'])
    expect(wrapper.findAll('.parts-board')[2].attributes('aria-label')).toContain('left as it is')
  })

  it('is done when the signs are kept, and says why a plain part stays', () => {
    expect(mount3({ selected: first, kept: [first, second] }).text()).toContain('All parts are kept')
    expect(mount3({ selected: concrete }).text()).toContain('looks plain, not a sign')
  })

  it('counts a plain part once the user keeps something on it', () => {
    expect(mount3({ selected: concrete, kept: [concrete] }).text()).toContain('1 of 3 kept')
  })
})

describe('BannerParts picture and cuts', () => {
  it('shows the texture with each part marked on it, the kept ones named as such', () => {
    const wrapper = mountParts({ selected: second, kept: [first] })

    expect(wrapper.get('img').attributes('src')).toBe('data:x')
    expect(wrapper.findAll('.parts-board').map((b) => b.attributes('aria-label'))).toEqual([
      'Part 1 · 512×64 · kept',
      'Part 2 · 512×64',
      'Part 3 · 512×64',
    ])
  })

  it('chooses a part when it is clicked on the picture', async () => {
    const wrapper = mountParts({ selected: first })

    await wrapper.findAll('.parts-board')[2].trigger('click')

    expect(wrapper.emitted('select')).toEqual([[third]])
  })

  it('keeps the cut tools out of the way, in an Adjust the cuts section', () => {
    const wrapper = mountParts({ selected: first })

    expect(wrapper.get('details summary').text()).toBe('Adjust the cuts')
    expect(wrapper.get('details').element.hasAttribute('open')).toBe(false)
    expect(wrapper.get('details').text()).toContain('Reset cuts')
  })

  it('goes back to the whole texture from the adjust section', async () => {
    const wrapper = mountParts({ selected: first })

    await button(wrapper, 'Whole texture')?.trigger('click')

    expect(wrapper.emitted('select')?.[0]).toEqual([undefined])
  })

  it('cuts the part under the pointer in a cut mode instead of choosing it', async () => {
    const wrapper = mountParts({ selected: first })
    const stage = wrapper.get('[class*="bg-checkerboard"]').element
    stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 512, height: 192 }) as DOMRect
    await button(wrapper, 'Cut vertically')?.trigger('click')

    await wrapper.findAll('.parts-board')[0].trigger('click', { clientX: 200, clientY: 10 })

    expect(wrapper.emitted('cut')).toEqual([[first, 'vertical', 200]])
    expect(wrapper.emitted('select')).toBeUndefined()
  })

  it('cuts across in the horizontal mode and can reset the cuts', async () => {
    const wrapper = mountParts({ selected: first })
    const stage = wrapper.get('[class*="bg-checkerboard"]').element
    stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 512, height: 192 }) as DOMRect
    await button(wrapper, 'Cut horizontally')?.trigger('click')

    await wrapper.findAll('.parts-board')[1].trigger('click', { clientX: 10, clientY: 90 })
    await button(wrapper, 'Reset cuts')?.trigger('click')

    expect(wrapper.emitted('cut')).toEqual([[second, 'horizontal', 90]])
    expect(wrapper.emitted('restore')).toHaveLength(1)
  })
})

describe('BannerParts split in two', () => {
  const only = (view: 'bar' | 'map') =>
    mount(BannerParts, {
      props: { texture, boards, selected: first, canKeep: true, only: view },
    })

  it('has a slim bar that switches part and keeps it, with no picture', async () => {
    const wrapper = only('bar')

    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('details').exists()).toBe(false)
    expect(wrapper.text()).toContain('Part 1 of 3')
    await wrapper.findAll('.parts-step')[1].trigger('click')
    await wrapper.get('.parts-keep').trigger('click')

    expect(wrapper.emitted('select')).toEqual([[second]])
    expect(wrapper.emitted('keep')).toHaveLength(1)
  })

  it('has a map with the cut tools and the advice, without the part steps', () => {
    const wrapper = only('map')

    expect(wrapper.find('img').exists()).toBe(true)
    expect(wrapper.find('details').exists()).toBe(true)
    expect(wrapper.find('.parts-step').exists()).toBe(false)
    expect(wrapper.text()).toContain('only when you pick one')
  })

  it('can leave a part without a banner from the slim bar', async () => {
    const wrapper = only('bar')

    await wrapper.get('.parts-leave').trigger('click')

    expect(wrapper.emitted('leave')).toHaveLength(1)
    expect(wrapper.emitted('keep')).toBeUndefined()
  })
})

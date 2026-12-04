import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { Texture } from '@/types/index'
import BannerPreview from './BannerPreview.vue'

const texture = {
  id: 't1',
  name: 'board.dds',
  width: 512,
  height: 128,
  previewUrl: 'data:current',
} as Texture

function mountPreview(props: Partial<InstanceType<typeof BannerPreview>['$props']> = {}) {
  return mount(BannerPreview, {
    props: { texture, isRendering: false, previewUrl: 'data:new', ...props },
  })
}

describe('BannerPreview', () => {
  it('shows the new texture over the current one in one frame, at its real size', () => {
    const wrapper = mountPreview()

    expect(wrapper.get('img[alt="Current board.dds"]').attributes('src')).toBe('data:current')
    expect(wrapper.get('img[alt="New board.dds"]').attributes('src')).toBe('data:new')
    expect(wrapper.text()).toContain('New, at 512×128')
  })

  it('lets the new and current banner be compared by dragging a divider', async () => {
    const wrapper = mountPreview()
    const overlay = () =>
      wrapper.get('img[alt="New board.dds"]').element.parentElement as HTMLElement

    expect(overlay().style.clipPath).toContain('40%')
    await wrapper.get('input[type="range"]').setValue('25')

    expect(overlay().style.clipPath).toContain('75%')
    expect(wrapper.find('[data-divider]').exists()).toBe(true)
  })

  it('has nothing to compare until both pictures exist', () => {
    const wrapper = mountPreview({ previewUrl: undefined })

    expect(wrapper.find('input[type="range"]').exists()).toBe(false)
    expect(wrapper.find('[data-divider]').exists()).toBe(false)
  })

  it('shows the real pixels on demand', async () => {
    const wrapper = mountPreview()
    const width = () => (wrapper.findComponent({ name: 'BannerCompare' }).vm as unknown as {
      frame: { width: string }
    }).frame.width

    expect(width()).toContain('100cqw')
    await wrapper.get('button[aria-pressed]').trigger('click')

    expect(width()).toBe('512px')
    expect(wrapper.get('button[aria-pressed]').text()).toContain('Fit to window')
  })

  it('dims the picture and says so once a redraw turns out to be slow', async () => {
    vi.useFakeTimers()
    const wrapper = mountPreview({ isRendering: true })
    const frame = wrapper.get('[data-divider]').element.parentElement as HTMLElement

    await vi.advanceTimersByTimeAsync(300)

    expect(frame.style.opacity).toBe('0.55')
    expect(wrapper.text()).toContain('Updating')
    vi.useRealTimers()
  })

  it('shows nothing for a redraw that is quick, so dragging does not flicker', async () => {
    vi.useFakeTimers()
    const wrapper = mountPreview({ isRendering: true })
    const frame = wrapper.get('[data-divider]').element.parentElement as HTMLElement

    await vi.advanceTimersByTimeAsync(100)
    await wrapper.setProps({ isRendering: false })
    await vi.advanceTimersByTimeAsync(300)

    expect(frame.style.opacity).toBe('1')
    expect(wrapper.text()).not.toContain('Updating')
    vi.useRealTimers()
  })

  it('keeps the last good picture beside an error and names it', () => {
    const wrapper = mountPreview({ error: 'render failed' })

    expect(wrapper.text()).toContain('render failed')
    expect(wrapper.text()).toContain('last one that worked')
    expect(wrapper.find('img[alt="New board.dds"]').exists()).toBe(true)
  })

  it('shows a spinner while a slow render is going on', async () => {
    vi.useFakeTimers()
    const wrapper = mountPreview({ isRendering: true })
    await vi.advanceTimersByTimeAsync(300)
    expect(wrapper.find('.animate-spin').exists()).toBe(true)
    vi.useRealTimers()
    expect(mountPreview().find('.animate-spin').exists()).toBe(false)
  })

  it('shows an error', () => {
    expect(mountPreview({ error: 'render failed' }).text()).toContain('render failed')
  })

  it('has no new image until one is rendered', () => {
    expect(mountPreview({ previewUrl: undefined }).find('img[alt="New board.dds"]').exists()).toBe(
      false,
    )
  })

  it('shows a turned tall flag lying flat, as it is composed', () => {
    const tall = { ...texture, width: 256, height: 1024 } as Texture
    const wrapper = mountPreview({ texture: tall, turn: 'cw' })

    expect(wrapper.findAll('[data-flat]')).toHaveLength(1)
  })

  it('shows a tall flag upright when it is not turned', () => {
    const tall = { ...texture, width: 256, height: 1024 } as Texture

    expect(mountPreview({ texture: tall, turn: 'none' }).find('[data-flat]').exists()).toBe(false)
  })

  it('also shows a turned flag upright, as it sits in the game', () => {
    const tall = { ...texture, width: 256, height: 1024 } as Texture
    const wrapper = mountPreview({ texture: tall, turn: 'cw' })

    expect(wrapper.text()).toContain('Upright, as it sits in the game')
    expect(wrapper.find('img[alt="New board.dds upright"]').exists()).toBe(true)
    expect(wrapper.find('img[alt="Current board.dds upright"]').exists()).toBe(true)
  })

  it('shows no upright view for a wide texture or a flag left upright', () => {
    const tall = { ...texture, width: 256, height: 1024 } as Texture

    expect(mountPreview({ turn: 'cw' }).text()).not.toContain('Upright')
    expect(mountPreview({ texture: tall, turn: 'none' }).text()).not.toContain('Upright')
  })

  it('lets the real-pixel view be explored from the keyboard and left with Escape', async () => {
    const wrapper = mountPreview()
    await wrapper.get('button[aria-pressed]').trigger('click')
    const region = wrapper.get('[role="region"]')

    expect(region.attributes('tabindex')).toBe('0')
    await region.trigger('keydown', { key: 'ArrowRight' })
    expect((region.element as HTMLElement).scrollLeft).toBe(48)
    await region.trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    expect((region.element as HTMLElement).scrollLeft).toBe(48 + 192)

    await region.trigger('keydown', { key: 'Escape' })

    expect(wrapper.find('[role="region"]').exists()).toBe(false)
    expect(wrapper.get('button[aria-pressed]').text()).toContain('Real pixels')
  })

  it('is not a keyboard region while the picture is fitted', () => {
    expect(mountPreview().find('[role="region"]').exists()).toBe(false)
  })
})

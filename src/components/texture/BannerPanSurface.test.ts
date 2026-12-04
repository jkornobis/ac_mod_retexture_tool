import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BannerPanSurface from './BannerPanSurface.vue'

const rect = { left: 0, top: 0, width: 512, height: 128 } as DOMRect

async function drag(wrapper: ReturnType<typeof mount>, from: number, to: number) {
  const el = wrapper.element as HTMLElement
  el.getBoundingClientRect = () => rect
  const at = (type: string, x: number) =>
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: 0 }))
  at('pointerdown', from)
  at('pointermove', to)
  await wrapper.vm.$nextTick()
}

describe('BannerPanSurface', () => {
  it('moves the banner with the pointer, in texture pixels', async () => {
    // Shown at half size: 50 screen pixels are 100 texture pixels; the banner overflows by 400.
    const wrapper = mount(BannerPanSurface, {
      props: { size: { width: 1024, height: 256 }, room: { x: -400, y: 0 }, align: { x: 0.5, y: 0.5 } },
    })

    await drag(wrapper, 100, 150)

    expect(wrapper.emitted('change')?.[0]?.[0]).toBeCloseTo(0.5 - 100 / 400)
    expect(wrapper.emitted('change')?.[0]?.[1]).toBe(0.5)
  })

  it('does nothing when the banner fills the space exactly', async () => {
    const wrapper = mount(BannerPanSurface, {
      props: { size: { width: 1024, height: 256 }, room: { x: 0, y: 0 }, align: { x: 0.5, y: 0.5 } },
    })

    await drag(wrapper, 100, 150)

    expect(wrapper.emitted('change')).toBeUndefined()
  })
})

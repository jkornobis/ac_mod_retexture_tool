import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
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
    props: { texture, isRendering: false, canApply: true, previewUrl: 'data:new', ...props },
  })
}

describe('BannerPreview', () => {
  it('shows the current texture next to the new one at its real size', () => {
    const wrapper = mountPreview()

    expect(wrapper.get('img[alt="Current board.dds"]').attributes('src')).toBe('data:current')
    expect(wrapper.get('img[alt="New board.dds"]').attributes('src')).toBe('data:new')
    expect(wrapper.text()).toContain('New, at 512×128')
  })

  it('shows a spinner while rendering', () => {
    expect(mountPreview({ isRendering: true }).find('.animate-spin').exists()).toBe(true)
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

  it('uses a custom label for the button', () => {
    expect(mountPreview({ applyLabel: 'Use for 3 textures' }).get('button').text()).toBe(
      'Use for 3 textures',
    )
    expect(mountPreview().get('button').text()).toBe('Use this banner')
  })

  it('emits apply when the button is clicked', async () => {
    const wrapper = mountPreview()

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('apply')).toHaveLength(1)
  })

  it('cannot apply while there is nothing to apply', async () => {
    const wrapper = mountPreview({ canApply: false })

    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
  })
})

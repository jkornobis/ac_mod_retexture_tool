import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BannerStep from './BannerStep.vue'

function mountStep(open: boolean, changed = false) {
  return mount(BannerStep, {
    props: { title: 'Choose your logo', summary: 'LMCC', open, changed },
    slots: { default: '<p>content</p>' },
  })
}

describe('BannerStep', () => {
  it('shows its title and a one-line summary even when closed', () => {
    const wrapper = mountStep(false)

    expect(wrapper.text()).toContain('Choose your logo')
    expect(wrapper.text()).toContain('LMCC')
    expect(wrapper.text()).not.toContain('content')
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('false')
  })

  it('shows its content when open', () => {
    const wrapper = mountStep(true)

    expect(wrapper.text()).toContain('content')
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('true')
  })

  it('asks to be opened or closed when the header is clicked', async () => {
    const wrapper = mountStep(false)

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('toggle')).toHaveLength(1)
  })

  it('marks a step that was changed and lets it be reset', async () => {
    const wrapper = mountStep(true, true)

    expect(wrapper.find('[data-changed]').exists()).toBe(true)
    expect(wrapper.text()).toContain('(changed)')
    await wrapper.get('button:not([aria-expanded])').trigger('click')

    expect(wrapper.emitted('reset')).toHaveLength(1)
  })

  it('shows neither mark nor reset on a step left as it was', () => {
    const wrapper = mountStep(true)

    expect(wrapper.find('[data-changed]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Reset this step')
  })

  it('points its header at the content it opens', () => {
    const wrapper = mountStep(true)

    const id = wrapper.get('button').attributes('aria-controls')
    expect(wrapper.get('[role="region"]').attributes('id')).toBe(id)
  })
})

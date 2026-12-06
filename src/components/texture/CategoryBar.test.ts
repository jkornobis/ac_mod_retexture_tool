import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import CategoryBar from './CategoryBar.vue'

function mountBar(props: Partial<InstanceType<typeof CategoryBar>['$props']> = {}) {
  return mount(CategoryBar, {
    props: {
      categories: ['all', 'props', 'sponsors'],
      selectedCount: 0,
      isDecoding: false,
      ...props,
    },
  })
}

const buttonText = (wrapper: ReturnType<typeof mountBar>, text: string) =>
  wrapper.findAll('button').find((b) => b.text().includes(text))

describe('CategoryBar', () => {
  it('names the sponsors tag Sponsors, with no count beside it', () => {
    const wrapper = mountBar()

    expect(buttonText(wrapper, 'Sponsors')?.text()).toBe('Sponsors')
  })

  it('offers to select the replaced textures only when there are some, and says it', async () => {
    expect(buttonText(mountBar(), 'Select replaced')).toBeUndefined()

    const wrapper = mountBar({ replacedCount: 88 })
    const button = buttonText(wrapper, 'Select replaced')
    await button?.trigger('click')

    expect(button?.text()).toContain('88')
    expect(wrapper.emitted('select-replaced')).toHaveLength(1)
  })

  it('has no bulk Replace selected button', () => {
    expect(buttonText(mountBar({ selectedCount: 3 }), 'Replace selected')).toBeUndefined()
  })
})

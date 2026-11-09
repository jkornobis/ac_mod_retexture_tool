import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BannerActions from './BannerActions.vue'

function mountActions(props: Partial<InstanceType<typeof BannerActions>['$props']> = {}) {
  return mount(BannerActions, { props: { canApply: true, ...props } })
}

const named = (wrapper: ReturnType<typeof mountActions>, text: string) =>
  wrapper.findAll('button').find((b) => b.text() === text)

describe('BannerActions', () => {
  it('names the consequence on the main button', () => {
    expect(named(mountActions(), 'Use this banner')).toBeDefined()
    expect(
      named(mountActions({ applyLabel: 'Use for 3 textures' }), 'Use for 3 textures'),
    ).toBeDefined()
  })

  it.each([
    ['Use this banner', 'apply'],
    ['Save to library', 'save'],
    ['Open library', 'library'],
    ['Cancel', 'cancel'],
  ])('%s asks for %s', async (label, event) => {
    const wrapper = mountActions()

    await named(wrapper, label)?.trigger('click')

    expect(wrapper.emitted(event)).toHaveLength(1)
  })

  it('cannot use or save while there is nothing to use', () => {
    const wrapper = mountActions({ canApply: false })

    expect(named(wrapper, 'Use this banner')?.attributes('disabled')).toBeDefined()
    expect(named(wrapper, 'Save to library')?.attributes('disabled')).toBeDefined()
    expect(named(wrapper, 'Open library')?.attributes('disabled')).toBeUndefined()
  })

  it('shows a notice when there is one', () => {
    expect(mountActions({ notice: 'Saved to your library' }).text()).toContain(
      'Saved to your library',
    )
    expect(mountActions().text()).not.toContain('Saved')
  })
})

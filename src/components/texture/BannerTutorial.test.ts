import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BannerTutorial from './BannerTutorial.vue'

describe('BannerTutorial', () => {
  it('says once that nothing is applied until Use is pressed', () => {
    expect(mount(BannerTutorial).text()).toContain('Nothing is applied until you press Use.')
  })

  it('can be dismissed', async () => {
    const wrapper = mount(BannerTutorial)

    await wrapper.get('button[aria-label="Dismiss the hint"]').trigger('click')

    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BannerFolderBar from './BannerFolderBar.vue'

function mountBar(props: Partial<InstanceType<typeof BannerFolderBar>['$props']> = {}) {
  return mount(BannerFolderBar, {
    props: { folder: '/lib', bannerCount: 3, isLoading: false, ...props },
  })
}

describe('BannerFolderBar', () => {
  it('asks to choose a folder, and explains what goes in it, on first run', () => {
    const wrapper = mountBar({ folder: undefined, bannerCount: 0 })

    expect(wrapper.get('button').text()).toBe('Choose library folder')
    expect(wrapper.text()).toContain('Choose the folder that holds your banner images')
  })

  it('shows the current folder and offers to change it', () => {
    const wrapper = mountBar()

    expect(wrapper.get('button').text()).toBe('Change library folder')
    expect(wrapper.text()).toContain('/lib')
  })

  it('says so when the folder holds no banners', () => {
    expect(mountBar({ bannerCount: 0 }).text()).toContain('No PNG banners in this folder.')
  })

  it('shows progress while reading and a message when reading fails', () => {
    expect(mountBar({ isLoading: true }).text()).toContain('Reading banners')
    expect(mountBar({ loadError: 'not readable' }).text()).toContain('not readable')
  })

  it('stays quiet when the folder has banners', () => {
    expect(mountBar().findAll('p')).toHaveLength(0)
  })

  it('emits choose when the button is clicked', async () => {
    const wrapper = mountBar()

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('choose')).toHaveLength(1)
  })
})

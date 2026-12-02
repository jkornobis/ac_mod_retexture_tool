import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetAppView, useAppView } from '@/composables/useAppView'

vi.mock('@/components/texture/BannerPickerDialog.vue', () => ({
  default: { name: 'BannerPickerDialog', props: { inline: Boolean, studio: Boolean, textures: Array }, template: '<div />' },
}))

import StudioView from './StudioView.vue'

const picker = (wrapper: ReturnType<typeof mount>) =>
  wrapper.getComponent({ name: 'BannerPickerDialog' })

beforeEach(() => resetAppView())

describe('StudioView', () => {
  it('shows the Studio on the whole page, designed on a wide banner to start with', () => {
    const wrapper = mount(StudioView)

    expect(picker(wrapper).props('textures')).toMatchObject([{ width: 2048, height: 256 }])
    expect(wrapper.find('.studio-trip').exists()).toBe(false)
  })

  it('redraws on the size the user picks', async () => {
    const wrapper = mount(StudioView)
    await picker(wrapper).vm.$emit('resize', { width: 512, height: 128 })

    expect(picker(wrapper).props('textures')).toMatchObject([{ width: 512, height: 128 }])
  })

  it('opened from a texture, starts at its size and goes straight back once saved', async () => {
    const app = useAppView()
    app.makeBannerFor({ textureId: 't1', textureName: 'board.dds', width: 1024, height: 512 })
    const wrapper = mount(StudioView)

    expect(picker(wrapper).props('textures')).toMatchObject([{ width: 1024, height: 512 }])
    expect(wrapper.find('.studio-trip').text()).toContain('Making a banner for board.dds')

    await picker(wrapper).vm.$emit('saved', '/lib/new.png')

    expect(app.view.value).toBe('textures')
    expect(app.comingBack.value).toMatchObject({ textureId: 't1', savedPath: '/lib/new.png' })
    expect(app.justSaved.value).toBeUndefined()
  })

  it('goes back to the library after a plain new banner, pointing it out', async () => {
    const app = useAppView()
    app.showStudio()
    const wrapper = mount(StudioView)

    await picker(wrapper).vm.$emit('saved', '/lib/new.png')

    expect(app.view.value).toBe('library')
    expect(app.libraryPage.value).toBe('grid')
    expect(app.justSaved.value).toBe('/lib/new.png')
    app.showTextures()
    expect(app.justSaved.value).toBeUndefined()
  })

  it('can go back to the texture without saving anything', async () => {
    const app = useAppView()
    app.makeBannerFor({ textureId: 't1', textureName: 'board.dds', width: 1024, height: 512 })
    const wrapper = mount(StudioView)

    await wrapper.find('.studio-return').trigger('click')

    expect(app.view.value).toBe('textures')
    expect(app.comingBack.value?.savedPath).toBeUndefined()
  })

  it('forgets the trip when the user goes to the library instead', () => {
    const app = useAppView()
    app.makeBannerFor({ textureId: 't1', textureName: 'board.dds', width: 1024, height: 512 })

    app.showLibrary()

    expect(app.trip.value).toBeUndefined()
  })
})

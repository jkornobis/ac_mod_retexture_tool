import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { GUIDE } from '@/lib/bannerGuide'
import BannerGuide from './BannerGuide.vue'

function mountGuide(section: 'library' | 'studio' | 'replace') {
  return mount(BannerGuide, { props: { section }, attachTo: document.body })
}

describe('BannerGuide', () => {
  it('has a chapter for the library, the Studio and the Replace window, each with steps', () => {
    expect(GUIDE.map((chapter) => chapter.value)).toEqual(['library', 'studio', 'replace'])
    for (const chapter of GUIDE) expect(chapter.steps.length).toBeGreaterThan(0)
  })

  it('opens on the chapter of the window the help button is in', async () => {
    const wrapper = mountGuide('studio')

    await wrapper.get('.banner-guide-open').trigger('click')

    const selected = document.body.querySelector('.guide-tab[aria-selected="true"]')
    expect(selected?.textContent).toContain('Studio')
    wrapper.unmount()
  })

  it('switches chapter from its tabs, and opens on its own chapter again next time', async () => {
    const wrapper = mountGuide('library')
    await wrapper.get('.banner-guide-open').trigger('click')

    const tabs = [...document.body.querySelectorAll<HTMLButtonElement>('.guide-tab')]
    tabs[2].click()
    await wrapper.vm.$nextTick()
    expect(document.body.querySelector('.guide-tab[aria-selected="true"]')?.textContent).toContain(
      'Put a banner',
    )

    ;(wrapper.vm as unknown as { open: () => void }).open()
    await wrapper.vm.$nextTick()
    expect(document.body.querySelector('.guide-tab[aria-selected="true"]')?.textContent).toContain(
      'Banner Library',
    )
    wrapper.unmount()
  })
})

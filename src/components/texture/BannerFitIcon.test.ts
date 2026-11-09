import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BannerFitIcon from './BannerFitIcon.vue'

describe('BannerFitIcon', () => {
  it('draws a different picture for each way of fitting', () => {
    const drawn = (mode: 'stretch' | 'contain' | 'cover') =>
      mount(BannerFitIcon, { props: { mode } }).html()

    const [stretch, contain, cover] = [drawn('stretch'), drawn('contain'), drawn('cover')]

    expect(new Set([stretch, contain, cover]).size).toBe(3)
    expect(stretch).toContain('data-fit-icon')
  })

  it('is decoration only, hidden from screen readers', () => {
    expect(mount(BannerFitIcon, { props: { mode: 'cover' } }).get('svg').attributes('aria-hidden')).toBe('true')
  })
})

import { describe, expect, it } from 'vitest'
import type { Texture } from '@/types/index'
import { twinKey, withoutTwins } from './twins'

const tex = (id: string, over: Partial<Texture> = {}) =>
  ({ id, name: 'a.dds', path: `/m/${id}/car.kn5`, source: 'kn5', kn5File: 'car.kn5', width: 8, height: 8, format: 'DXT5', ...over }) as Texture

describe('twins', () => {
  it('keeps one texture from identical copies of a kn5', () => {
    expect(withoutTwins([tex('1'), tex('2'), tex('3', { name: 'b.dds' })]).map((t) => t.id)).toEqual(['1', '3'])
  })
  it('never merges different sizes or loose files', () => {
    expect(twinKey(tex('1'))).not.toBe(twinKey(tex('2', { width: 16 })))
    expect(withoutTwins([tex('1', { source: 'file' as never }), tex('2', { source: 'file' as never })])).toHaveLength(2)
  })
})

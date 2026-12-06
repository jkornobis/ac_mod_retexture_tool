import { describe, expect, it } from 'vitest'
import type { Texture } from '@/types/index'
import { isCompanionMap } from './companionMap'
import { sponsorIds } from './sponsorTag'

function tex(name: string, extra: Partial<Texture> = {}): Texture {
  return {
    id: `${extra.kn5File ?? 'a.kn5'}/${name}`,
    name,
    path: name,
    source: 'kn5',
    kn5File: 'a.kn5',
    category: 'props',
    width: 1024,
    height: 1024,
    format: 'DXT5',
    previewUrl: '',
    isDecoded: true,
    ...extra,
  }
}

describe('sponsorIds', () => {
  it('tags a texture by a whole word in its name', () => {
    const list = [tex('barr_lman_pitwall_sign_combine_004_diff.dds'), tex('signal_box.dds')]

    expect(sponsorIds(list)).toEqual(new Set([list[0].id]))
  })

  it('reads camel case and separators', () => {
    const list = [tex('PitBanner01.dds'), tex('Sponsors-left.dds')]

    expect(sponsorIds(list).size).toBe(2)
  })

  it('tags a long strip that is not road, terrain or sky', () => {
    const strip = tex('wall_a.dds', { width: 2048, height: 256 })
    const road = tex('asphalt.dds', { width: 2048, height: 256, category: 'road' })
    const boldLook = { solid: 1, chroma: 0.3, contrast: 0.6, normal: 0 }

    expect(sponsorIds([strip, road], new Map([[strip.id, boldLook], [road.id, boldLook]]))).toEqual(
      new Set([strip.id]),
    )
  })

  it('leaves a plain square texture alone', () => {
    expect(sponsorIds([tex('concrete.dds')]).size).toBe(0)
  })

  it('gives a companion map the tag of its colour texture only', () => {
    const colour = tex('flag_a_diff.dds')
    const normal = tex('flag_a_diff_nm.dds')
    const other = tex('wall_nm.dds')

    expect(sponsorIds([colour, normal, other])).toEqual(new Set([colour.id, normal.id]))
  })

  it('does not match a map to a colour texture of another archive', () => {
    const colour = tex('flag_a.dds')
    const normal = tex('flag_a_nm.dds', { kn5File: 'b.kn5' })

    expect(sponsorIds([colour, normal]).has(normal.id)).toBe(false)
  })
})

describe('isCompanionMap', () => {
  it('spots normal and specular maps', () => {
    expect(isCompanionMap(tex('wall_nm.dds'))).toBe(true)
    expect(isCompanionMap(tex('wall_spec.dds'))).toBe(true)
    expect(isCompanionMap(tex('wall_nomr.dds'))).toBe(true)
    expect(isCompanionMap(tex('wall_nrml.dds'))).toBe(true)
    expect(isCompanionMap(tex('wall_normal.dds'))).toBe(true)
    expect(isCompanionMap(tex('barr_jersey_default_001_normal2.dds'))).toBe(true)
    expect(isCompanionMap(tex('wall_nm01.dds'))).toBe(true)
    for (const typo of ['nomral', 'nornal', 'norml', 'normaal', 'nrmal', 'normla'])
      expect(isCompanionMap(tex(`wall_${typo}.dds`))).toBe(true)
    expect(isCompanionMap(tex('wall_novel.dds'))).toBe(false)
    expect(isCompanionMap(tex('wall.dds'))).toBe(false)
  })
})

describe('sponsorIds by brand and spelling', () => {
  it('knows a brand, even glued to another word, and the spelling "sponser"', () => {
    const glued = tex('x_audisport_001_diff.dds')
    const list = [glued, tex('sponsers_concrete_a.dds'), tex('co_lowsign_total_001.dds')]
    const bold = { solid: 1, chroma: 0.3, contrast: 0.6, normal: 0 }

    expect(sponsorIds(list, new Map([[glued.id, bold]])).size).toBe(3)
  })

  it('does not take "design" for a sign', () => {
    expect(sponsorIds([tex('design_wall.dds')]).size).toBe(0)
  })
})

describe('sponsorIds relies on no one track layout', () => {
  const bold = { solid: 1, chroma: 0.3, contrast: 0.6, normal: 0 }
  const grey = { solid: 1, chroma: 0.02, contrast: 0.2, normal: 0 }

  it('keeps a brand or a strip out until the picture agrees', () => {
    const brand = tex('dunlop_bridge_001.dds')
    const strip = tex('gate_00.dds', { width: 2048, height: 256 })

    expect(sponsorIds([brand, strip]).size).toBe(0)
    expect(
      sponsorIds([brand, strip], new Map([[brand.id, bold], [strip.id, grey]])),
    ).toEqual(new Set([brand.id]))
  })

  it('takes a sponsor word at once, with no folder or prefix habit assumed', () => {
    expect(sponsorIds([tex('anything_banner_x.dds'), tex('barr_wall.dds')]).size).toBe(1)
  })
})

describe('sponsorIds with what a small copy of each texture showed', () => {
  const look = (solid: number, chroma: number, contrast: number, normal = 0) => ({
    solid,
    chroma,
    contrast,
    normal,
  })

  it('leaves out a fence, and a plain grey wall, and keeps a bold one or one not yet read', () => {
    const fence = tex('flag_fence_a.dds')
    const wall = tex('sign_wall_a.dds')
    const bold = tex('flag_board_a.dds')
    const greyText = tex('sign_white_text.dds')
    const unknown = tex('flag_other.dds')
    const relief = tex('barr_jersey_default_001_diff.dds')
    const measured = new Map([
      [relief.id, look(1, 0.3, 0.2, 0.95)],
      [fence.id, look(0.2, 0.3, 0.8)],
      [wall.id, look(0.95, 0.02, 0.2)],
      [bold.id, look(0.95, 0.4, 0.7)],
      [greyText.id, look(0.95, 0.01, 0.9)],
    ])

    expect(sponsorIds([fence, wall, bold, greyText, unknown, relief], measured)).toEqual(
      new Set([bold.id, greyText.id, unknown.id]),
    )
  })
})

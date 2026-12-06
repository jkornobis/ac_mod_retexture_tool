export type GuideSection = 'library' | 'studio' | 'replace'

export interface GuideChapter {
  value: GuideSection
  title: string
  summary: string
  steps: string[]
}

export const GUIDE: GuideChapter[] = [
  {
    value: 'library',
    title: 'Banner Library',
    summary: 'Your logos and finished banners, ready to put on any texture.',
    steps: [
      'Choose the folder that holds your logos and banners. Every picture in it appears here.',
      'Click a banner to open it, rename it or delete it. Sort and search to find one quickly.',
      'New banner opens the Studio to design one.',
      'On a texture, each logo shows how well it fits, so you can pick one that suits the space.',
    ],
  },
  {
    value: 'studio',
    title: 'Studio',
    summary: 'Design a banner: background, flag, logo and cloth folds.',
    steps: [
      'Design at: pick the size of the texture you will cover.',
      'Start from a look, or open Background, Flag or picture, Logo, Fabric folds and Options.',
      'Pick a logo in the column on the right, and drag the preview to move it.',
      'Changes show instantly. Nothing is kept until you press Save to library. Undo and redo are at the bottom.',
    ],
  },
  {
    value: 'replace',
    title: 'Put a banner on a texture',
    summary: 'Choose the area first, then the banner.',
    steps: [
      'Pick the area: Whole texture, A part of it for a sheet with several signs, or My own box to cover one sponsor.',
      'Pick a banner. Fit decides how it fills the space: Stretch, Fit inside or Fill. Drag the picture to move it, or use the arrow keys (Shift for bigger steps).',
      'A part of it: click a part on the picture, keep it, move to the next, then Use the kept parts.',
      'My own box: click a sign and the box fits itself, or drag to draw one. Ctrl+Z undoes a box.',
      'Before you repack, back your work up: Select replaced, then Extract with the backup option ticked.',
    ],
  },
]

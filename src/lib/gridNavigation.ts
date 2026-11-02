/** Where focus goes when an arrow key is pressed in a grid with `columns` columns. */
export function nextGridIndex(key: string, index: number, count: number, columns: number): number {
  if (count === 0) return -1
  const step: Record<string, number> = {
    ArrowRight: 1,
    ArrowLeft: -1,
    ArrowDown: columns,
    ArrowUp: -columns,
  }
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  const target = index + (step[key] ?? 0)
  return target >= 0 && target < count ? target : index
}

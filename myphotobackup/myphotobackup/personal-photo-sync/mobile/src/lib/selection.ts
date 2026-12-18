import type { DateNode, MediaItem } from './dates'

/**
 * The dates chosen for backup, stored as the widest thing that was ticked.
 * Ticking March keeps including files added to March later; ticking each of its
 * days does not. "*" is everything.
 */
export type Selection = ReadonlySet<string>

export type CheckState = 'all' | 'some' | 'none'

export const EVERYTHING = '*'

/** The key and every wider key that contains it. */
function covering(key: string): string[] {
  const date = key.split('#')[0]!
  const keys = [EVERYTHING]
  if (/^\d{4}/.test(date)) keys.push(date.slice(0, 4))
  if (date.length >= 7 && date[4] === '-') keys.push(date.slice(0, 7))
  if (date !== keys[keys.length - 1]) keys.push(date)
  if (date !== key) keys.push(key)
  return keys
}

export function isSelected(selection: Selection, key: string): boolean {
  return covering(key).some((k) => selection.has(k))
}

export function checkState(selection: Selection, node: DateNode): CheckState {
  if (isSelected(selection, node.key)) return 'all'
  const states = node.children.map((c) => checkState(selection, c))
  if (states.length && states.every((s) => s === 'all')) return 'all'
  return states.some((s) => s !== 'none') ? 'some' : 'none'
}

/**
 * Ticks or unticks one year, month or day. `roots` is the whole library, needed
 * to break a wider tick into its parts when something inside it is unticked.
 */
export function toggle(selection: Selection, roots: DateNode[], node: DateNode): Set<string> {
  const next = new Set(selection)
  const select = checkState(selection, node) !== 'all'

  if (!select) {
    let siblings = roots
    for (const key of covering(node.key).slice(0, -1)) {
      const parent = siblings.find((n) => n.key === key)
      if (next.delete(key)) {
        for (const c of parent ? parent.children : siblings) next.add(c.key)
      }
      if (parent) siblings = parent.children
    }
  }

  // Whatever was ticked inside this node is replaced by the new answer.
  for (const key of next) {
    if (key === node.key || key.startsWith(`${node.key}-`) || key.startsWith(`${node.key}#`)) next.delete(key)
  }
  if (select) next.add(node.key)
  return next
}

/** The files under every ticked date, newest first. */
export function selectedItems(selection: Selection, roots: DateNode[]): MediaItem[] {
  const all = (node: DateNode): MediaItem[] => [...node.items, ...node.children.flatMap(all)]
  return roots.flatMap((n) => (isSelected(selection, n.key) ? all(n) : selectedItems(selection, n.children)))
}

export function selectedTotals(selection: Selection, roots: DateNode[]): { photos: number; videos: number } {
  const totals = { photos: 0, videos: 0 }
  const walk = (nodes: DateNode[]) => {
    for (const n of nodes) {
      if (isSelected(selection, n.key)) {
        totals.photos += n.photos
        totals.videos += n.videos
      } else {
        walk(n.children)
      }
    }
  }
  walk(roots)
  return totals
}

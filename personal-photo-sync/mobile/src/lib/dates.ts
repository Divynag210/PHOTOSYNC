export interface MediaItem {
  id: string
  filename: string
  video: boolean
  /** Milliseconds since 1970, or null when the phone recorded no date at all. */
  takenAt: number | null
}

export interface DateNode {
  /** "2026", "2026-03", "2026-03-14" or "2026-03-14#<id>"; "unknown" for files without a date. */
  key: string
  level: 'year' | 'month' | 'day' | 'photo'
  label: string
  photos: number
  videos: number
  children: DateNode[]
  /** Only photos hold a file: their own. */
  items: MediaItem[]
}

export const UNKNOWN = 'unknown'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const two = (n: number) => String(n).padStart(2, '0')

/** The calendar day in the phone's time zone. */
export function dayKey(takenAt: number | null): string {
  if (takenAt === null) return UNKNOWN
  const d = new Date(takenAt)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

function node(key: string, level: DateNode['level'], label: string): DateNode {
  return { key, level, label, photos: 0, videos: 0, children: [], items: [] }
}

/** Year > month > day, newest first. Undated files come last. */
export function groupByDate(items: MediaItem[]): DateNode[] {
  const sorted = [...items].sort((a, b) => (b.takenAt ?? -Infinity) - (a.takenAt ?? -Infinity) || 0)
  const years: DateNode[] = []
  const byKey = new Map<string, DateNode>()

  const child = (list: DateNode[], key: string, level: DateNode['level'], label: () => string) => {
    let found = byKey.get(key)
    if (!found) {
      found = node(key, level, label())
      byKey.set(key, found)
      list.push(found)
    }
    return found
  }

  for (const item of sorted) {
    const day = dayKey(item.takenAt)
    const path: DateNode[] = []
    if (day === UNKNOWN) {
      path.push(child(years, UNKNOWN, 'day', () => 'No date'))
    } else {
      const [y, m, d] = day.split('-').map(Number) as [number, number, number]
      const year = child(years, day.slice(0, 4), 'year', () => String(y))
      const month = child(year.children, day.slice(0, 7), 'month', () => MONTHS[m - 1]!)
      const leaf = child(month.children, day, 'day', () => {
        return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]} ${d} ${MONTHS[m - 1]}`
      })
      path.push(year, month, leaf)
    }
    for (const n of path) {
      if (item.video) n.videos++
      else n.photos++
    }
    const parent = path[path.length - 1]!
    const leaf = node(`${parent.key}#${item.id}`, 'photo', item.filename)
    if (item.video) leaf.videos = 1
    else leaf.photos = 1
    leaf.items.push(item)
    parent.children.push(leaf)
  }
  return years
}

/** "2026-03-14 09:30:00" in the phone's time zone; empty when there is no date. */
export function wallClock(takenAt: number | null): string {
  if (takenAt === null) return ''
  const d = new Date(takenAt)
  return `${dayKey(takenAt)} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
}

export function describeCounts(photos: number, videos: number): string {
  const parts = []
  if (photos || !videos) parts.push(`${photos} ${photos === 1 ? 'photo' : 'photos'}`)
  if (videos) parts.push(`${videos} ${videos === 1 ? 'video' : 'videos'}`)
  return parts.join(', ')
}

import { ApiError, NetworkError } from './api'
import type { MediaItem } from './dates'

export interface Progress {
  done: number
  total: number
  sent: number
  /** Already on the PC. */
  skipped: number
  failed: number
}

export interface SyncResult extends Progress {
  /** Why it ended early; null when every file was tried or the person cancelled. */
  stopped: string | null
  /** The first thing that went wrong with a single file. */
  problem: string | null
}

/** After this many connection failures in a row, the PC is taken to be gone. */
const GIVE_UP_AFTER = 3

/**
 * Sends files one at a time. One bad file does not stop the rest, and running it
 * again only sends what is still missing.
 */
export async function sync(
  items: MediaItem[],
  send: (item: MediaItem) => Promise<'sent' | 'skipped'>,
  onProgress: (progress: Progress) => void,
  isCancelled: () => boolean,
): Promise<SyncResult> {
  const progress = { done: 0, total: items.length, sent: 0, skipped: 0, failed: 0 }
  let problem: string | null = null
  let lost = 0

  for (const item of items) {
    if (isCancelled()) break
    try {
      progress[await send(item)]++
      lost = 0
    } catch (error) {
      if (isCancelled()) break
      const message = error instanceof Error ? error.message : String(error)
      // Nothing else can succeed without a pairing or without room.
      if (error instanceof ApiError && (error.status === 401 || error.status === 507)) {
        return { ...progress, problem, stopped: message }
      }
      progress.failed++
      problem ??= `${item.filename}: ${message}`
      lost = error instanceof NetworkError ? lost + 1 : 0
      if (lost >= GIVE_UP_AFTER) return { ...progress, problem, stopped: message }
    }
    progress.done++
    onProgress({ ...progress })
  }
  return { ...progress, problem, stopped: null }
}

export function describeResult(r: SyncResult): string {
  const parts = [`${r.sent} sent`, `${r.skipped} already on the PC`]
  if (r.failed) parts.push(`${r.failed} failed`)
  const head = r.stopped ? `Stopped: ${r.stopped}` : r.done < r.total ? 'Cancelled.' : 'Backup finished.'
  return `${head} ${parts.join(', ')}.`
}

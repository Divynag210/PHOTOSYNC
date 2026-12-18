export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const power = bytes < 1 ? 0 : Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${(bytes / 1024 ** power).toFixed(power > 1 ? 1 : 0)} ${units[power]}`
}

export const monthName = (month: number): string =>
  new Date(2000, month - 1, 1).toLocaleString(undefined, { month: 'long' })

/** Capture times are wall-clock "Y-m-d H:i:s" strings and are shown as they are. */
export const formatCaptured = (value: string): string =>
  new Date(value.replace(' ', 'T')).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** A phone with the app open checks in every few seconds. */
export const isOnline = (device: { pairing: string; last_seen_at: string | null }): boolean =>
  device.pairing === 'paired' && device.last_seen_at !== null && Date.now() - Date.parse(device.last_seen_at) < 15_000

export const errorText = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

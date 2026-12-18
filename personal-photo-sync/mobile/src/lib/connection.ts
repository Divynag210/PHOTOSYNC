import { request } from './api'
import { isLocalUrl } from './offer'
import type { Connection } from './pairing'

export interface Health {
  service: string
  /** Stays the same for one PC, whatever its address. */
  id: string
  addresses: string[]
}

export type Probe = (url: string, timeoutMs: number) => Promise<Health | null>

const PORT = 8905
const BATCH = 48

export const probe: Probe = async (url, timeoutMs) => {
  try {
    const health = await request<Health>(url, '/health', { timeoutMs })
    return health.service === 'personal-photo-sync' ? health : null
  } catch {
    return null
  }
}

/** The first address where this PC answers, or null. */
function first(urls: string[], id: string, ask: Probe, timeoutMs: number): Promise<{ url: string; health: Health } | null> {
  return new Promise((resolve) => {
    let waiting = urls.length
    if (!waiting) resolve(null)
    for (const url of urls) {
      void ask(url, timeoutMs).then((health) => {
        if (health?.id === id) resolve({ url, health })
        else if (--waiting === 0) resolve(null)
      })
    }
  })
}

const unique = <T>(values: T[]) => [...new Set(values)]

/** Addresses that share the first three numbers with any of these, which is where a PC would be. */
export function neighbours(own: string[], known: string[]): string[] {
  const hosts = known.map((url) => url.replace(/^http:\/\//, '').replace(/:\d+$/, ''))
  const prefixes = unique([...own, ...hosts].map((ip) => ip.slice(0, ip.lastIndexOf('.') + 1))).slice(0, 4)
  return prefixes.flatMap((prefix) =>
    Array.from({ length: 254 }, (_, i) => `${prefix}${i + 1}`)
      .filter((ip) => !own.includes(ip))
      .map((ip) => `http://${ip}:${PORT}`),
  )
}

/**
 * Finds the paired PC again: first where it was, then (when `search` is set) by
 * asking every neighbouring address. Returns the connection with fresh addresses.
 */
export async function locate(
  connection: Connection,
  own: string[],
  search: boolean,
  ask: Probe = probe,
): Promise<Connection | null> {
  const known = unique([connection.url, ...connection.urls])
  let found = await first(known, connection.serverId, ask, 3_000)
  if (!found && search) {
    const candidates = neighbours(own, known)
    for (let i = 0; !found && i < candidates.length; i += BATCH) {
      found = await first(candidates.slice(i, i + BATCH), connection.serverId, ask, 1_500)
    }
  }
  if (!found) return null
  const urls = unique([found.url, ...found.health.addresses.filter(isLocalUrl), ...known]).slice(0, 8)
  return { ...connection, url: found.url, urls }
}

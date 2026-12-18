/** What the PC's QR code carries (see windows/src/main/pairing.ts). */
export interface PairingOffer {
  urls: string[]
  session: string
  secret: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SECRET = /^[0-9a-f]{64}$/i
/** A bare address on a private network: Wi-Fi and hotspot only, nothing on the internet. */
const OCTET = '(25[0-5]|2[0-4]\\d|1?\\d?\\d)'
const LOCAL = new RegExp(
  `^http://(10\\.${OCTET}|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\.${OCTET}\\.${OCTET}(:\\d{1,5})?/?$`,
)

export const isLocalUrl = (url: string): boolean => LOCAL.test(url)

/** Returns null for anything that is not a usable pairing code. */
export function parseOffer(text: string): PairingOffer | null {
  let data: unknown
  try {
    data = JSON.parse(text.trim())
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null) return null
  const { v, type, urls, session, secret } = data as Record<string, unknown>
  if (v !== 1 || type !== 'pps-pair' || !Array.isArray(urls)) return null
  if (typeof session !== 'string' || !UUID.test(session)) return null
  if (typeof secret !== 'string' || !SECRET.test(secret)) return null

  const usable = urls
    .filter((url): url is string => typeof url === 'string' && isLocalUrl(url))
    .map((url) => url.replace(/\/$/, ''))
  return usable.length ? { urls: usable, session, secret } : null
}

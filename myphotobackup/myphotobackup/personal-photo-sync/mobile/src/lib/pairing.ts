import { ApiError, type DeviceRecord, NetworkError, type PairingStatus, request } from './api'
import type { PairingOffer } from './offer'

export interface Connection {
  /** Where the PC answered last. */
  url: string
  /** Every address it has been known by. */
  urls: string[]
  serverId: string
  token: string
  device: DeviceRecord
}

export interface PhoneIdentity {
  device_name: string
  platform: 'android' | 'ios'
  client_uuid: string
}

/** Thrown when the person cancels on the phone. */
export class Cancelled extends Error {}

const POLL_MS = 2_000
/** The server expires a claim after five minutes; this only covers a phone that loses the server. */
const GIVE_UP_MS = 6 * 60_000

/** The first address to answer. Tried together, as a PC may list several that lead nowhere. */
function findServer(urls: string[]): Promise<{ url: string; id: string }> {
  return new Promise((resolve, reject) => {
    let waiting = urls.length
    const failed = () => {
      if (--waiting === 0) {
        reject(new NetworkError('The PC cannot be reached. Join the same Wi-Fi or hotspot and try again.'))
      }
    }
    for (const url of urls) {
      request<{ service?: string; id?: string }>(url, '/health', { timeoutMs: 10_000 }).then(
        (health) => (health.service === 'personal-photo-sync' && health.id ? resolve({ url, id: health.id }) : failed()),
        failed,
      )
    }
  })
}

/**
 * Claims the code, shows the verification number, then waits for the person at
 * the PC. Resolves with the connection to store.
 */
export async function pair(
  offer: PairingOffer,
  identity: PhoneIdentity,
  onCode: (verificationCode: string) => void,
  isCancelled: () => boolean,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => number = Date.now,
): Promise<Connection> {
  const { url, id: serverId } = await findServer(offer.urls)
  if (isCancelled()) throw new Cancelled()

  const claim = await request<{ claim_token: string; verification_code: string }>(url, '/pairing/claim', {
    method: 'POST',
    body: { session: offer.session, secret: offer.secret, ...identity },
  })
  onCode(claim.verification_code)

  const deadline = now() + GIVE_UP_MS
  while (now() < deadline) {
    await sleep(POLL_MS)
    if (isCancelled()) throw new Cancelled()

    let result: PairingStatus
    try {
      result = await request<PairingStatus>(url, '/pairing/status', {
        method: 'POST',
        body: { session: offer.session, claim_token: claim.claim_token },
      })
    } catch (error) {
      // A dropped connection or a busy server is worth another try.
      if (error instanceof NetworkError) continue
      if (error instanceof ApiError && (error.status === 429 || error.status >= 500)) continue
      throw error
    }

    // The token is sent once, so it is kept even if Cancel was pressed meanwhile.
    if (result.status === 'approved') return { url, urls: offer.urls, serverId, token: result.access_token, device: result.device }
    if (result.status === 'rejected') throw new Error('The PC rejected this phone.')
    if (result.status !== 'pending') throw new Error('The code expired. Show a new one on the PC.')
  }
  throw new Error('No answer from the PC. Show a new code and try again.')
}

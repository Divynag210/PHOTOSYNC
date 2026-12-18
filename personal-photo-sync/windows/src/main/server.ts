import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { rmSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { PairingStatus, Platform } from '../shared/types'
import { dateFolder, moveIntoPlace, receive, safeName, UploadError } from './files'
import { type Device, fileKey, type FileRecord, isIntact, type Store } from './store'

export const API_PORT = 8905
export const SERVICE_NAME = 'personal-photo-sync'
const PAIRING_MS = 5 * 60_000
const MAX_JSON_BYTES = 16 * 1024
const MAX_FILE_BYTES = 50 * 1024 ** 3
/** An upload that sends nothing for this long is given up. */
const STALL_MS = 60_000

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
const same = (a: string, b: string) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)))

/** This PC or a private network; never an address from the internet. */
export function isLocalCaller(address = ''): boolean {
  const ip = address.replace(/^::ffff:/, '')
  return ip === '::1' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(ip)
}

interface Session {
  id: string
  secret: string
  status: PairingStatus['status']
  expiresAt: number
  claim?: { token: string; code: string; name: string; platform: Platform; clientUuid: string }
}

/**
 * Receives phones on the local network. Pairing is: the PC shows a one-time
 * secret as a QR code, a phone claims it, the person approves after comparing a
 * six-digit number, and the phone collects its access token once.
 */
export function createSyncServer(
  store: Store,
  log: (message: string) => void,
  onChange: () => void = () => {},
  /** Where phones can reach this PC, so they can remember every address. */
  addresses: () => string[] = () => [],
) {
  /** When each device's "last seen" was last written to disk. */
  const saved = new Map<number, number>()
  // Only the code on screen is valid, and it need not survive a restart.
  let session: Session | null = null
  const expired = (s: Session) => (s.status === 'pending' || s.status === 'claimed') && Date.now() > s.expiresAt

  function describe(id: string): PairingStatus {
    const s = session?.id === id ? session : null
    return {
      id,
      status: !s ? 'cancelled' : expired(s) ? 'expired' : s.status,
      device_name: s?.claim?.name ?? null,
      platform: (s?.claim?.platform as PairingStatus['platform']) ?? null,
      verification_code: s?.claim?.code ?? null,
      expires_at: new Date(s?.expiresAt ?? 0).toISOString(),
    }
  }

  /** What the window on the PC may do. None of this is reachable over the network. */
  const pairing = {
    start() {
      session = {
        id: randomUUID(),
        secret: randomBytes(32).toString('hex'),
        status: 'pending',
        expiresAt: Date.now() + PAIRING_MS,
      }
      return { id: session.id, secret: session.secret, expires_at: new Date(session.expiresAt).toISOString() }
    },
    status: describe,
    decide(id: string, decision: 'approved' | 'rejected'): PairingStatus {
      if (session?.id !== id || session.status !== 'claimed' || expired(session)) {
        throw new Error('This pairing request is no longer waiting for an answer.')
      }
      session.status = decision
      return describe(id)
    },
    cancel(id: string) {
      if (session?.id === id && session.status !== 'completed') session = null
    },
  }

  async function body(request: IncomingMessage): Promise<Record<string, unknown>> {
    let text = ''
    for await (const chunk of request) {
      text += chunk
      if (text.length > MAX_JSON_BYTES) throw new UploadError(413, 'Request too large.')
    }
    try {
      const value = JSON.parse(text)
      if (value && typeof value === 'object') return value
    } catch {
      // Reported below.
    }
    throw new UploadError(400, 'Invalid request.')
  }

  function claim(input: Record<string, unknown>) {
    const { session: id, secret, device_name, platform, client_uuid } = input
    if (
      typeof device_name !== 'string' ||
      (platform !== 'android' && platform !== 'ios') ||
      typeof client_uuid !== 'string' ||
      !/^[A-Za-z0-9-]{16,64}$/.test(client_uuid)
    ) {
      throw new UploadError(400, 'Invalid request.')
    }
    if (!session || session.id !== id || typeof secret !== 'string' || !same(secret, session.secret) || session.status !== 'pending' || expired(session)) {
      throw new UploadError(410, 'This pairing code is not valid. Show a new one on the PC.')
    }
    // The name is shown to the person approving, so keep it to one printable line.
    const name = device_name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 80) || 'Phone'
    const token = randomBytes(32).toString('hex')
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    session.claim = { token, code, name, platform, clientUuid: client_uuid }
    session.status = 'claimed'
    session.expiresAt = Date.now() + PAIRING_MS
    return { claim_token: token, verification_code: code }
  }

  const present = (d: Device) => ({ id: d.id, uuid: d.clientUuid, name: d.name, platform: d.platform })

  function collect(input: Record<string, unknown>) {
    const claimed = session?.claim
    if (!session || !claimed || session.id !== input.session || typeof input.claim_token !== 'string' || !same(input.claim_token, claimed.token)) {
      throw new UploadError(404, 'This pairing request is not known.')
    }
    if (session.status === 'rejected' || session.status === 'completed') return { status: session.status }
    if (Date.now() > session.expiresAt) return { status: 'expired' }
    if (session.status !== 'approved') return { status: 'pending' }

    const token = `pps_${randomBytes(32).toString('hex')}`
    const device = store.pairDevice(claimed.clientUuid, claimed.name, claimed.platform, sha256(token))
    session.status = 'completed'
    log(`Paired ${device.name}`)
    onChange()
    return { status: 'approved', access_token: token, device: present(device) }
  }

  function authenticate(request: IncomingMessage): Device {
    const token = /^Bearer (pps_[0-9a-f]{64})$/.exec(request.headers.authorization ?? '')?.[1]
    const hash = token && sha256(token)
    const device = hash ? store.devices().find((d) => d.tokenHash === hash) : undefined
    if (!device) throw new UploadError(401, 'This phone is not paired.')
    // Kept current in memory for "connected now"; written at most once a minute.
    device.lastSeen = new Date().toISOString()
    if (Date.now() - (saved.get(device.id) ?? 0) > 60_000) {
      saved.set(device.id, Date.now())
      store.saveDevices()
    }
    return device
  }

  function described(query: URLSearchParams) {
    const name = query.get('name') ?? ''
    const size = Number(query.get('size'))
    const taken = query.get('taken') ?? ''
    if (!name || name.length > 500 || !Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_BYTES || taken.length > 19) {
      throw new UploadError(400, 'Invalid file description.')
    }
    return { name, size, taken, key: fileKey(name, size, taken), video: query.get('video') === '1' }
  }

  async function upload(request: IncomingMessage, device: Device, query: URLSearchParams) {
    const file = described(query)
    const root = store.storagePath()
    request.socket.setTimeout(STALL_MS, () => request.destroy())
    let received
    try {
      received = await receive(request, root, file.size)
    } finally {
      request.socket.setTimeout(0)
    }

    // The same content already here (renamed or copied on the phone) is not stored twice.
    const twin = store
      .files()
      .find((f) => f.deviceId === device.id && f.sha256 === received.sha256 && isIntact(f))
    let location: Pick<FileRecord, 'root' | 'path'>
    if (twin) {
      rmSync(received.temporary, { force: true })
      location = { root: twin.root, path: twin.path }
    } else {
      const folder = `${device.folder}/${dateFolder(file.taken)}`
      location = { root, path: moveIntoPlace(received.temporary, root, folder, safeName(file.name)) }
    }
    store.add({ deviceId: device.id, sha256: received.sha256, ...file, ...location })
    onChange()
    return { duplicate: twin !== undefined }
  }

  async function route(request: IncomingMessage): Promise<object> {
    const url = new URL(request.url ?? '/', 'http://pc')
    const at = `${request.method} ${url.pathname}`

    if (at === 'GET /api/v1/health') {
      return { status: 'ok', service: SERVICE_NAME, id: store.serverId(), addresses: addresses() }
    }
    if (at === 'POST /api/v1/pairing/claim') return claim(await body(request))
    if (at === 'POST /api/v1/pairing/status') return collect(await body(request))

    if (!url.pathname.startsWith('/api/v1/device')) throw new UploadError(404, 'Not found.')
    const device = authenticate(request)
    const mine = () => store.files().filter((f) => f.deviceId === device.id && isIntact(f))

    if (at === 'GET /api/v1/device') return present(device)
    if (at === 'DELETE /api/v1/device/token') {
      store.revoke(device.id)
      onChange()
      return {}
    }
    if (at === 'GET /api/v1/device/manifest') {
      const years = new Map<number, { year: number; count: number; bytes: number }>()
      for (const f of mine()) {
        const year = Number(f.taken.slice(0, 4)) || 0
        const group = years.get(year) ?? { year, count: 0, bytes: 0 }
        group.count++
        group.bytes += f.size
        years.set(year, group)
      }
      return { groups: [...years.values()] }
    }
    if (at === 'GET /api/v1/device/files') {
      const existing = store.find(device.id, described(url.searchParams).key)
      return { exists: existing !== undefined && isIntact(existing) }
    }
    if (at === 'PUT /api/v1/device/files') return upload(request, device, url.searchParams)
    throw new UploadError(404, 'Not found.')
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const send = (status: number, value: object) => {
      response.writeHead(status, { 'Content-Type': 'application/json', Connection: status < 400 ? 'keep-alive' : 'close' })
      response.end(JSON.stringify(value))
    }
    try {
      if (!isLocalCaller(request.socket.remoteAddress)) throw new UploadError(403, 'Local network only.')
      send(200, await route(request))
    } catch (error) {
      if (error instanceof UploadError) return send(error.status, { message: error.message })
      log(`Request failed: ${error instanceof Error ? error.message : String(error)}`)
      if (!response.destroyed) send(500, { message: 'The PC could not complete this. See its logs.' })
    }
  }

  const http = createServer((request, response) => void handle(request, response))
  // A large video may take far longer than Node's five-minute default.
  http.requestTimeout = 0

  return {
    pairing,
    listening: () => http.listening,
    start(port = API_PORT, host = '0.0.0.0'): Promise<number> {
      return new Promise((resolve, reject) => {
        const fail = (error: NodeJS.ErrnoException) =>
          reject(error.code === 'EADDRINUSE' ? new Error(`Port ${port} is used by another program.`) : error)
        http.once('error', fail)
        http.listen(port, host, () => {
          http.removeListener('error', fail)
          resolve((http.address() as { port: number }).port)
        })
      })
    },
    stop(): Promise<void> {
      return new Promise((resolve) => {
        if (!http.listening) return resolve()
        http.close(() => resolve())
        http.closeAllConnections()
      })
    },
  }
}

export type SyncServer = ReturnType<typeof createSyncServer>

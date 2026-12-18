import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
// The phone's own pairing code, so both ends are tested against each other.
import { request } from '../../mobile/src/lib/api'
import { type Connection, pair } from '../../mobile/src/lib/pairing'
import { safeName } from '../src/main/files'
import { localAddresses } from '../src/main/lan'
import { createLibrary } from '../src/main/library'
import { createSyncServer, isLocalCaller, type SyncServer } from '../src/main/server'
import { createStore, type Store } from '../src/main/store'

let work: string
let storage: string
let store: Store
let server: SyncServer
let base: string

beforeEach(async () => {
  work = mkdtempSync(join(tmpdir(), 'pps-'))
  storage = join(work, 'storage')
  store = createStore(join(work, 'data'), storage)
  server = createSyncServer(store, () => {})
  base = `http://127.0.0.1:${await server.start(0, '127.0.0.1')}`
})

afterEach(async () => {
  await server.stop()
  rmSync(work, { recursive: true, force: true })
})

async function pairPhone(name = 'Pixel', uuid = 'phone-0000-0000-0001'): Promise<Connection> {
  const session = server.pairing.start()
  return pair(
    { urls: [base], session: session.id, secret: session.secret },
    { device_name: name, platform: 'android', client_uuid: uuid },
    () => server.pairing.decide(session.id, 'approved'),
    () => false,
    async () => {},
  )
}

const query = (name: string, content: string, taken = '2026-03-14 09:30:00') =>
  `name=${encodeURIComponent(name)}&size=${Buffer.byteLength(content)}&taken=${encodeURIComponent(taken)}&video=0`

async function put(phone: Connection, name: string, content: string, taken?: string, announced = content) {
  const response = await fetch(`${base}/api/v1/device/files?${query(name, announced, taken)}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${phone.token}` },
    body: content,
  })
  return { status: response.status, body: (await response.json()) as { duplicate?: boolean } }
}

const has = (phone: Connection, name: string, content: string) =>
  request<{ exists: boolean }>(base, `/device/files?${query(name, content)}`, { token: phone.token })

describe('sync server', () => {
  it('pairs a phone and stores its files by device, year and month', async () => {
    const phone = await pairPhone()
    expect(await has(phone, 'a.jpg', 'one')).toEqual({ exists: false })

    expect((await put(phone, 'a.jpg', 'one')).status).toBe(200)

    expect(readFileSync(join(storage, 'Pixel', '2026', '03', 'a.jpg'), 'utf8')).toBe('one')
    expect(await has(phone, 'a.jpg', 'one')).toEqual({ exists: true })
    expect(createLibrary(store).stats()).toMatchObject({ photos: 1, bytes: 3 })
    expect(createLibrary(store).groups()[0]).toMatchObject({ year: 2026, months: [{ month: 3, count: 1 }] })
  })

  it('never overwrites, stores the same content once and notices a deleted file', async () => {
    const phone = await pairPhone()
    await put(phone, 'a.jpg', 'one')
    await put(phone, 'a.jpg', 'two!')
    expect(readdirSync(join(storage, 'Pixel', '2026', '03')).sort()).toEqual(['a (2).jpg', 'a.jpg'])

    expect((await put(phone, 'copy.jpg', 'one')).body.duplicate).toBe(true)
    expect(readdirSync(join(storage, 'Pixel', '2026', '03'))).toHaveLength(2)

    rmSync(join(storage, 'Pixel', '2026', '03', 'a.jpg'))
    expect(await has(phone, 'a.jpg', 'one')).toEqual({ exists: false })
  })

  it('keeps nothing of an incomplete upload', async () => {
    const phone = await pairPhone()
    expect((await put(phone, 'a.jpg', 'short', undefined, 'much longer than sent')).status).toBe(400)
    expect(readdirSync(join(storage, '.incoming'))).toEqual([])
    expect(await has(phone, 'a.jpg', 'much longer than sent')).toEqual({ exists: false })
  })

  it('cannot be made to write outside its folder', async () => {
    const phone = await pairPhone('..\\..\\evil')
    await put(phone, '..\\..\\..\\out.jpg', 'x')
    expect(readFileSync(join(storage, 'evil', '2026', '03', 'out.jpg'), 'utf8')).toBe('x')
    expect(safeName('CON.txt')).toBe('_CON.txt')
    expect(safeName('..')).toBe('file')
  })

  it('remembers phones and files after a restart, and keeps a re-paired phone in its folder', async () => {
    const first = await pairPhone()
    await put(first, 'a.jpg', 'one')
    writeFileSync(join(work, 'data', 'files.jsonl'), readFileSync(join(work, 'data', 'files.jsonl'), 'utf8') + '{"cut')

    const reopened = createStore(join(work, 'data'), storage)
    expect(reopened.files()).toHaveLength(1)
    expect(reopened.devices()).toHaveLength(1)

    await pairPhone('Pixel renamed')
    expect(store.devices()).toMatchObject([{ folder: 'Pixel', name: 'Pixel renamed' }])
    await expect(request(base, '/device', { token: first.token })).rejects.toMatchObject({ status: 401 })
  })

  it('refuses unknown tokens, revoked phones and used or stale codes', async () => {
    await expect(request(base, '/device/manifest', { token: `pps_${'0'.repeat(64)}` })).rejects.toMatchObject({ status: 401 })
    const phone = await pairPhone()
    store.revoke(1)
    expect((await put(phone, 'a.jpg', 'one')).status).toBe(401)

    const session = server.pairing.start()
    server.pairing.cancel(session.id)
    const claim = request(base, '/pairing/claim', {
      method: 'POST',
      body: { session: session.id, secret: session.secret, device_name: 'X', platform: 'android', client_uuid: 'x'.repeat(20) },
    })
    await expect(claim).rejects.toMatchObject({ status: 410 })
  })

  it('accepts only this PC and private networks', () => {
    for (const ip of ['127.0.0.1', '::1', '192.168.1.5', '::ffff:10.0.0.3', '172.20.10.2']) expect(isLocalCaller(ip), ip).toBe(true)
    for (const ip of ['8.8.8.8', '172.32.0.1', '2001:db8::1', '']) expect(isLocalCaller(ip), ip).toBe(false)
  })

  it('lists Wi-Fi and hotspot addresses, not virtual adapters', () => {
    const at = (address: string, internal = false) => [{ family: 'IPv4' as const, address, internal, netmask: '', mac: '', cidr: null }]
    expect(
      localAddresses({ 'Wi-Fi': at('192.168.0.5'), 'vEthernet (WSL)': at('172.18.0.1'), Loopback: at('127.0.0.1', true), Mobile: at('100.64.0.1') }),
    ).toEqual(['192.168.0.5'])
  })
})

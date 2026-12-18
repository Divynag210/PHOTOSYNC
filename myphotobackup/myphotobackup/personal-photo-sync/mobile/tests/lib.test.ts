import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError, request } from '../src/lib/api'
import { groupByDate, type MediaItem, UNKNOWN } from '../src/lib/dates'
import { locate, neighbours, type Probe } from '../src/lib/connection'
import { parseOffer } from '../src/lib/offer'
import { Cancelled, pair } from '../src/lib/pairing'
import { checkState, EVERYTHING, selectedItems, selectedTotals, toggle } from '../src/lib/selection'
import { describeResult, sync } from '../src/lib/sync'

const session = '3f2b8c1e-1111-4222-8333-944445555666'
const secret = 'ab'.repeat(32)
const code = (over: object = {}) =>
  JSON.stringify({ v: 1, type: 'pps-pair', urls: ['http://192.168.1.5:8905'], session, secret, ...over })

describe('parseOffer', () => {
  it('accepts the code the desktop app shows', () => {
    const urls = ['http://192.168.1.5:8905', 'http://10.0.0.2:8905', 'http://172.20.10.3:8905']
    expect(parseOffer(code({ urls }))).toEqual({ urls, session, secret })
  })

  it('rejects other codes and anything not on a private network', () => {
    expect(parseOffer('https://example.com')).toBeNull()
    expect(parseOffer(code({ v: 2 }))).toBeNull()
    expect(parseOffer(code({ type: 'wifi' }))).toBeNull()
    expect(parseOffer(code({ secret: 'short' }))).toBeNull()
    for (const url of [
      'https://a.example.com',
      'http://8.8.8.8:8905',
      'http://172.32.0.1',
      'http://192.168.1.5.evil.com',
      'http://10.0.0.1@evil.com',
      'http://192.168.1.5/path',
    ]) {
      expect(parseOffer(code({ urls: [url] })), url).toBeNull()
    }
  })
})

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime()
const item = (id: string, takenAt: number | null, video = false): MediaItem => ({ id, filename: id, takenAt, video })
const library = [
  item('a', at(2026, 3, 14)),
  item('b', at(2026, 3, 14), true),
  item('c', at(2026, 3, 2)),
  item('d', at(2026, 1, 5)),
  item('e', at(2025, 12, 31)),
  item('f', null),
]

describe('groupByDate', () => {
  it('builds years, months and days, newest first, with undated files last', () => {
    const tree = groupByDate(library)
    expect(tree.map((n) => n.key)).toEqual(['2026', '2025', UNKNOWN])
    expect(tree[0]!.children.map((n) => n.key)).toEqual(['2026-03', '2026-01'])
    expect(tree[0]!.children[0]!.children.map((n) => n.key)).toEqual(['2026-03-14', '2026-03-02'])
    expect(tree[0]).toMatchObject({ photos: 3, videos: 1 })
  })
})

describe('selection', () => {
  const tree = groupByDate(library)
  const [y2026, y2025, undated] = tree as [(typeof tree)[0], (typeof tree)[0], (typeof tree)[0]]
  const march = y2026.children[0]!
  const the14th = march.children[0]!

  it('ticks a whole month and counts it', () => {
    const s = toggle(new Set(), tree, march)
    expect([...s]).toEqual(['2026-03'])
    expect(checkState(s, y2026)).toBe('some')
    expect(checkState(s, the14th)).toBe('all')
    expect(selectedTotals(s, tree)).toEqual({ photos: 2, videos: 1 })
  })

  it('unticking a day keeps the rest of the year', () => {
    const s = toggle(new Set(['2026']), tree, the14th)
    expect([...s].sort()).toEqual(['2026-01', '2026-03-02'])
    expect(selectedTotals(s, tree)).toEqual({ photos: 2, videos: 0 })
  })

  it('unticking inside "everything" keeps the other years and undated files', () => {
    const s = toggle(new Set([EVERYTHING]), tree, y2025)
    expect([...s].sort()).toEqual(['2026', UNKNOWN])
    expect(toggle(new Set([EVERYTHING]), tree, undated).has(UNKNOWN)).toBe(false)
  })

  it('ticking a year replaces the ticks inside it', () => {
    const s = toggle(new Set(['2026-03-02', '2025']), tree, y2026)
    expect([...s].sort()).toEqual(['2025', '2026'])
  })

  it('treats a parent whose every child is ticked as ticked, and unticks it', () => {
    const all = new Set(['2026-03', '2026-01'])
    expect(checkState(all, y2026)).toBe('all')
    expect(toggle(all, tree, y2026).size).toBe(0)
  })
})

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status })

describe('request and pair', () => {
  afterEach(() => vi.unstubAllGlobals())

  const identity = { device_name: 'Pixel', platform: 'android' as const, client_uuid: 'x'.repeat(36) }
  const offer = parseOffer(code())!
  const device = { id: 1, uuid: 'u', name: 'Pixel', platform: 'android' }
  const run = (responses: (Response | Error)[], cancelled = () => false) => {
    const fetch = vi.fn(async () => {
      const next = responses.shift()!
      if (next instanceof Error) throw next
      return next
    })
    vi.stubGlobal('fetch', fetch)
    const codes: string[] = []
    const result = pair(offer, identity, (c) => codes.push(c), cancelled, async () => {})
    return { result, codes, fetch }
  }
  const start = () => [
    reply(200, { service: 'personal-photo-sync', id: 'pc-1' }),
    reply(200, { claim_token: 'c'.repeat(64), verification_code: '012345' }),
  ]

  it('shows the number, waits through dropped connections and returns the token', async () => {
    const { result, codes } = run([
      ...start(),
      reply(200, { status: 'pending' }),
      new TypeError('offline'),
      reply(429, { message: 'slow down' }),
      reply(200, { status: 'approved', access_token: 'pps_t', device }),
    ])
    await expect(result).resolves.toEqual({ url: 'http://192.168.1.5:8905', urls: ['http://192.168.1.5:8905'], serverId: 'pc-1', token: 'pps_t', device })
    expect(codes).toEqual(['012345'])
  })

  it('reports rejection', async () => {
    await expect(run([...start(), reply(200, { status: 'rejected' })]).result).rejects.toThrow('rejected')
  })

  it("passes on the server's reason for refusing a used code", async () => {
    const { result } = run([start()[0]!, reply(410, { message: 'This pairing code is not valid.' })])
    await expect(result).rejects.toThrow('This pairing code is not valid.')
  })

  it('stops when cancelled', async () => {
    let asked = 0
    const { result } = run(start(), () => asked++ > 0)
    await expect(result).rejects.toBeInstanceOf(Cancelled)
  })

  it('sends no claim to an address where something else answers', async () => {
    const { result, fetch } = run([reply(200, { service: 'other' })])
    await expect(result).rejects.toBeInstanceOf(NetworkError)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('handles empty, HTML and unauthorised answers', async () => {
    vi.stubGlobal('fetch', async () => reply(204))
    await expect(request('https://a', '/x', { method: 'DELETE' })).resolves.toBeUndefined()
    vi.stubGlobal('fetch', async () => new Response('<html>portal</html>'))
    await expect(request('https://a', '/x')).rejects.toBeInstanceOf(NetworkError)
    vi.stubGlobal('fetch', async () => reply(401, { message: 'Unauthenticated.' }))
    await expect(request('https://a', '/x')).rejects.toBeInstanceOf(ApiError)
  })
})

describe('picking single photos', () => {
  const tree = groupByDate(library)
  const march = tree[0]!.children[0]!
  const the14th = march.children[0]!
  const [first, second] = the14th.children as [(typeof tree)[0], (typeof tree)[0]]
  const ids = (s: Set<string>) => selectedItems(s, tree).map((i) => i.id).sort()

  it('ticks one photo, and marks its day and month as partly ticked', () => {
    const s = toggle(new Set(), tree, first)
    expect(ids(s)).toEqual(['a'])
    expect(checkState(s, the14th)).toBe('some')
    expect(checkState(s, march)).toBe('some')
    expect(selectedTotals(s, tree)).toEqual({ photos: 1, videos: 0 })
  })

  it('unticks one photo out of a ticked month', () => {
    expect(ids(toggle(new Set(['2026-03']), tree, second))).toEqual(['a', 'c'])
  })

  it('ticking a day replaces the photos ticked in it', () => {
    expect([...toggle(toggle(new Set(), tree, first), tree, the14th)]).toEqual(['2026-03-14'])
  })

  it('works for files without a date', () => {
    const undated = tree[2]!
    const s = toggle(new Set(), tree, undated.children[0]!)
    expect(ids(s)).toEqual(['f'])
    expect(toggle(s, tree, undated).size).toBe(0)
  })
})

describe('finding the PC again', () => {
  const connection = {
    url: 'http://192.168.1.5:8905',
    urls: ['http://192.168.1.5:8905'],
    serverId: 'pc-1',
    token: 't',
    device: { id: 1, uuid: 'u', name: 'n', platform: 'android' as const },
  }
  const pcAt = (address: string, id = 'pc-1'): Probe => async (url) =>
    url === address ? { service: 'personal-photo-sync', id, addresses: [address, 'http://evil.example.com'] } : null

  it('stays where the PC was', async () => {
    const found = await locate(connection, [], false, pcAt(connection.url))
    expect(found?.url).toBe(connection.url)
    expect(found?.urls).toEqual([connection.url])
  })

  it('searches the networks the phone is on, such as its own hotspot', async () => {
    const found = await locate(connection, ['10.20.30.1'], true, pcAt('http://10.20.30.77:8905'))
    expect(found?.url).toBe('http://10.20.30.77:8905')
    expect(found?.urls).toContain(connection.url)
  })

  it('does not search unless asked, and ignores another PC', async () => {
    expect(await locate(connection, ['10.20.30.1'], false, pcAt('http://10.20.30.77:8905'))).toBeNull()
    expect(await locate(connection, [], true, pcAt(connection.url, 'other-pc'))).toBeNull()
  })

  it('searches the phone own network first and skips the phone itself', () => {
    const list = neighbours(['10.0.0.1'], ['http://192.168.1.5:8905'])
    expect(list[0]).toBe('http://10.0.0.2:8905')
    expect(list).toHaveLength(253 + 254)
  })
})

describe('sync', () => {
  const files = ['a', 'b', 'c', 'd', 'e'].map((id) => item(id, null))
  const run = (outcomes: ('sent' | 'skipped' | Error)[], cancelAfter = Infinity) => {
    let calls = 0
    return sync(
      files,
      async () => {
        const next = outcomes[calls++]!
        if (next instanceof Error) throw next
        return next
      },
      () => {},
      () => calls >= cancelAfter,
    )
  }

  it('sends the ticked files only', () => {
    const tree = groupByDate(library)
    expect(selectedItems(new Set(['2026-03-14', '2025']), tree).map((i) => i.id).sort()).toEqual(['a', 'b', 'e'])
  })

  it('counts what was sent, skipped and failed, and carries on', async () => {
    const result = await run(['sent', 'skipped', new ApiError(400, 'bad'), 'sent', 'sent'])
    expect(result).toMatchObject({ done: 5, sent: 3, skipped: 1, failed: 1, stopped: null, problem: 'c: bad' })
    expect(describeResult(result)).toBe('Backup finished. 3 sent, 1 already on the PC, 1 failed.')
  })

  it('stops when the PC is gone, full or no longer paired', async () => {
    const gone = new NetworkError('gone')
    expect(await run(['sent', gone, gone, gone])).toMatchObject({ stopped: 'gone', sent: 1, failed: 3 })
    expect(await run([new ApiError(507, 'full')])).toMatchObject({ stopped: 'full', done: 0 })
    expect(await run([new ApiError(401, 'unpaired')])).toMatchObject({ stopped: 'unpaired' })
  })

  it('stops when cancelled', async () => {
    const result = await run(['sent', 'sent', 'sent'], 2)
    expect(result).toMatchObject({ done: 2, sent: 2, stopped: null })
    expect(describeResult(result)).toContain('Cancelled.')
  })
})

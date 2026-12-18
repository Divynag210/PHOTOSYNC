import { statfsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import type { PhotoFilter, PhotoPage, Stats, StorageInfo, YearGroup } from '../shared/types'
import { type FileRecord, fullPath, isIntact, type Store } from './store'

const PER_PAGE = 100

/** Read-only views of what has been received, and the storage folder setting. */
export function createLibrary(store: Store) {
  /** Each stored file once, however many records point at it. */
  const all = (deviceId?: number): FileRecord[] => {
    const byPath = new Map<string, FileRecord>()
    for (const f of store.files()) {
      if (!deviceId || f.deviceId === deviceId) byPath.set(fullPath(f), f)
    }
    return [...byPath.values()].filter(isIntact)
  }

  const storage = (): StorageInfo => {
    const path = store.storagePath()
    try {
      mkdirSync(path, { recursive: true })
      const probe = join(path, `.write-test-${process.pid}`)
      writeFileSync(probe, 'ok')
      rmSync(probe)
      const disk = statfsSync(path)
      return { path, ok: true, free_bytes: disk.bavail * disk.bsize }
    } catch {
      return { path, ok: false, free_bytes: null }
    }
  }

  return {
    storage,

    setStorage(input: string): StorageInfo {
      const path = resolve(input)
      const inside = (folder?: string) =>
        !!folder && `${path}${sep}`.toLowerCase().startsWith(`${resolve(folder)}${sep}`.toLowerCase())
      // A folder on a local drive, not a bare drive or a network share.
      if (!/^[A-Za-z]:\\[^\\]/.test(path)) throw new Error('Choose a folder on a local drive, such as D:\\PhotoBackup.')
      if ([process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)']].some(inside)) {
        throw new Error('That folder belongs to Windows or to an application.')
      }
      store.setStoragePath(path)
      return storage()
    },

    stats(): Stats {
      const files = all()
      const last = store.files().reduce((latest, f) => (f.uploadedAt > latest ? f.uploadedAt : latest), '')
      return {
        photos: files.filter((f) => !f.video).length,
        videos: files.filter((f) => f.video).length,
        bytes: files.reduce((sum, f) => sum + f.size, 0),
        last_backup_at: last || null,
        devices: store.devices().map((d) => {
          const own = all(d.id)
          return {
            id: d.id,
            name: d.name,
            platform: d.platform,
            folder: d.folder,
            count: own.length,
            bytes: own.reduce((sum, f) => sum + f.size, 0),
            pairing: d.tokenHash ? 'paired' : 'revoked',
            last_seen_at: d.lastSeen,
          }
        }),
      }
    },

    groups(deviceId?: number): YearGroup[] {
      const years: YearGroup[] = []
      const newest = all(deviceId).sort((a, b) => b.taken.localeCompare(a.taken))
      for (const f of newest) {
        const year = Number(f.taken.slice(0, 4)) || 0
        const month = Number(f.taken.slice(5, 7)) || 0
        let y = years.find((n) => n.year === year)
        if (!y) years.push((y = { year, count: 0, bytes: 0, months: [] }))
        let m = y.months.find((n) => n.month === month)
        if (!m) y.months.push((m = { month, count: 0, videos: 0, bytes: 0 }))
        y.count++
        y.bytes += f.size
        m.count++
        m.bytes += f.size
        if (f.video) m.videos++
      }
      return years
    },

    photos(filter: PhotoFilter): PhotoPage {
      const matching = all(filter.device_id)
        .filter((f) => filter.year === undefined || (Number(f.taken.slice(0, 4)) || 0) === filter.year)
        .filter((f) => filter.month === undefined || (Number(f.taken.slice(5, 7)) || 0) === filter.month)
        .filter((f) => !filter.type || f.video === (filter.type === 'video'))
        .sort((a, b) => b.taken.localeCompare(a.taken) || b.id - a.id)
      const page = filter.page ?? 1
      return {
        data: matching.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((f) => ({
          id: f.id,
          device_id: f.deviceId,
          filename: f.name,
          media_type: f.video ? 'video' : 'photo',
          size: f.size,
          captured_at: f.taken,
        })),
        page,
        last_page: Math.max(1, Math.ceil(matching.length / PER_PAGE)),
        total: matching.length,
      }
    },

    pathOf(id: number): string | undefined {
      const file = store.files().find((f) => f.id === id)
      return file && fullPath(file)
    },
  }
}

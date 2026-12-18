import { randomUUID } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Platform } from '../shared/types'
import { safeName } from './files'

export interface Device {
  id: number
  name: string
  platform: Platform
  folder: string
  clientUuid: string
  /** SHA-256 of the access token; null once revoked. */
  tokenHash: string | null
  lastSeen: string | null
}

export interface FileRecord {
  id: number
  deviceId: number
  /** How the phone identifies the file: name, size and capture time. */
  key: string
  name: string
  root: string
  /** Relative to root, with "/". */
  path: string
  size: number
  sha256: string
  taken: string
  video: boolean
  uploadedAt: string
}

export const fileKey = (name: string, size: number, taken: string): string => `${name}|${size}|${taken}`

export const fullPath = (file: FileRecord): string => join(file.root, file.path)

/** A record whose file has since been moved or changed on the PC counts as not backed up. */
export function isIntact(file: FileRecord): boolean {
  try {
    return statSync(fullPath(file)).size === file.size
  } catch {
    return false
  }
}

/** Settings, paired devices and the list of received files, as plain files in `directory`. */
export function createStore(directory: string, defaultStorage: string) {
  mkdirSync(directory, { recursive: true })
  const settingsFile = join(directory, 'settings.json')
  const devicesFile = join(directory, 'devices.json')
  const filesFile = join(directory, 'files.jsonl')

  const read = <T>(file: string, fallback: T): T => {
    try {
      return JSON.parse(readFileSync(file, 'utf8')) as T
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback
      throw error // Never overwrite a damaged file with an empty one.
    }
  }
  const write = (file: string, value: unknown) => {
    writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2))
    renameSync(`${file}.tmp`, file)
  }

  const settings: { storagePath: string; serverId?: string } = read(settingsFile, { storagePath: defaultStorage })
  // Lets a paired phone recognise this PC after its address has changed.
  if (!settings.serverId) {
    settings.serverId = randomUUID()
    write(settingsFile, settings)
  }
  const devices = read<Device[]>(devicesFile, [])
  // One line per upload; a later line for the same file replaces the earlier one.
  const files = new Map<string, FileRecord>()
  let nextId = 1
  let log = ''
  try {
    log = readFileSync(filesFile, 'utf8')
  } catch {
    // Nothing has been received yet.
  }
  // A line cut short by a crash is skipped, and the next record starts on a line of its own.
  if (log && !log.endsWith('\n')) appendFileSync(filesFile, '\n')
  for (const line of log.split('\n')) {
    try {
      const file = JSON.parse(line) as FileRecord
      files.set(`${file.deviceId}|${file.key}`, file)
      nextId = Math.max(nextId, file.id + 1)
    } catch {
      // Empty or damaged.
    }
  }

  return {
    serverId: () => settings.serverId!,
    storagePath: () => settings.storagePath,
    setStoragePath(path: string) {
      settings.storagePath = path
      write(settingsFile, settings)
    },

    devices: () => devices,
    saveDevices: () => write(devicesFile, devices),

    /** A phone keeps its record and folder when it pairs again. */
    pairDevice(clientUuid: string, name: string, platform: Platform, tokenHash: string): Device {
      let device = devices.find((d) => d.clientUuid === clientUuid)
      if (!device) {
        const taken = new Set(devices.map((d) => d.folder.toLowerCase()))
        const base = safeName(name, 'Phone')
        let folder = base
        for (let n = 2; taken.has(folder.toLowerCase()); n++) folder = `${base}-${n}`
        const id = Math.max(0, ...devices.map((d) => d.id)) + 1
        device = { id, name, platform, folder, clientUuid, tokenHash, lastSeen: null }
        devices.push(device)
      }
      Object.assign(device, { name, tokenHash, lastSeen: new Date().toISOString() })
      this.saveDevices()
      return device
    },

    revoke(id: number) {
      const device = devices.find((d) => d.id === id)
      if (!device) return
      device.tokenHash = null
      this.saveDevices()
    },

    files: () => [...files.values()],
    find: (deviceId: number, key: string) => files.get(`${deviceId}|${key}`),
    add(record: Omit<FileRecord, 'id' | 'uploadedAt'>): FileRecord {
      const file = { ...record, id: nextId++, uploadedAt: new Date().toISOString() }
      appendFileSync(filesFile, `${JSON.stringify(file)}\n`)
      files.set(`${file.deviceId}|${file.key}`, file)
      return file
    },
  }
}

export type Store = ReturnType<typeof createStore>

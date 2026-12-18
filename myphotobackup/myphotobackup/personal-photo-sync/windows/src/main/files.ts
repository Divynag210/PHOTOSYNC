import { createHash, randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statfsSync } from 'node:fs'
import { extname, join } from 'node:path'
import { type Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const INCOMING = '.incoming'
const MAX_NAME = 150
/** Left free on the drive after any upload. */
const SPARE_BYTES = 500 * 1024 ** 2

/** Turns an untrusted name into a safe Windows file or folder name. */
export function safeName(name: string, fallback = 'file'): string {
  // Only what follows the last separator, so a name can never climb out of its folder.
  let clean = name.replace(/^.*[\\/]/s, '').replace(/[\x00-\x1f<>:"|?*]/g, '_')
  // Windows drops trailing dots and spaces; a leading dot would hide the file.
  clean = clean.replace(/^[ .]+|[ .]+$/g, '')
  if (!clean) return fallback
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(clean)) clean = `_${clean}`
  if (clean.length > MAX_NAME) {
    const extension = extname(clean).length <= 11 ? extname(clean) : ''
    clean = clean.slice(0, MAX_NAME - extension.length) + extension
  }
  return clean
}

/** "2026/03" from the phone's "2026-03-14 09:30:00". */
export function dateFolder(taken: string): string {
  const match = /^(\d{4})-(\d{2})-\d{2} /.exec(taken)
  return match ? `${match[1]}/${match[2]}` : 'Unknown date'
}

export class UploadError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface Received {
  temporary: string
  sha256: string
}

/** Streams an upload to a temporary file. Nothing appears in the library until it is complete. */
export async function receive(source: Readable, root: string, size: number): Promise<Received> {
  const incoming = join(root, INCOMING)
  mkdirSync(incoming, { recursive: true })
  const disk = statfsSync(incoming)
  if (disk.bavail * disk.bsize < size + SPARE_BYTES) throw new UploadError(507, 'Not enough space on the PC.')

  const temporary = join(incoming, `${randomBytes(12).toString('hex')}.part`)
  const hash = createHash('sha256')
  let received = 0
  const measure = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length
      if (received > size) return done(new UploadError(400, 'The file is larger than announced.'))
      hash.update(chunk)
      done(null, chunk)
    },
  })
  try {
    await pipeline(source, measure, createWriteStream(temporary, { flags: 'wx' }))
    if (received !== size) throw new UploadError(400, 'The file did not arrive completely.')
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
  return { temporary, sha256: hash.digest('hex') }
}

/**
 * Moves a received file to its final place without overwriting anything. All
 * synchronous, so two uploads cannot pick the same free name.
 */
export function moveIntoPlace(temporary: string, root: string, folder: string, filename: string): string {
  mkdirSync(join(root, folder), { recursive: true })
  const extension = extname(filename)
  const stem = filename.slice(0, filename.length - extension.length)
  let name = filename
  for (let n = 2; existsSync(join(root, folder, name)); n++) name = `${stem} (${n})${extension}`
  renameSync(temporary, join(root, folder, name))
  return `${folder}/${name}`
}

/** Removes part files abandoned by an earlier run. */
export function removeStaleParts(root: string): void {
  try {
    for (const name of readdirSync(join(root, INCOMING))) {
      if (name.endsWith('.part')) rmSync(join(root, INCOMING, name), { force: true })
    }
  } catch {
    // Nothing has been received yet.
  }
}

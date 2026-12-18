import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'

const MAX_BYTES = 5 * 1024 * 1024
const TAIL_BYTES = 128 * 1024

export function createLogger(directory: string) {
  mkdirSync(directory, { recursive: true })
  const file = join(directory, 'app.log')

  return {
    file,
    write(message: string): void {
      try {
        if (statSync(file).size > MAX_BYTES) renameSync(file, `${file}.1`)
      } catch {
        // The file does not exist yet.
      }
      appendFileSync(file, `[${new Date().toISOString()}] ${message.trimEnd()}\n`)
    },
  }
}

/** The end of a log file, without loading the whole file. */
export async function tail(file: string): Promise<string> {
  let handle
  try {
    handle = await open(file, 'r')
  } catch {
    return ''
  }
  try {
    const { size } = await handle.stat()
    const length = Math.min(size, TAIL_BYTES)
    const buffer = Buffer.alloc(length)
    await handle.read(buffer, 0, length, size - length)
    const text = buffer.toString('utf8')
    // Drop the partial first line when the start was cut off.
    return size > length ? text.slice(text.indexOf('\n') + 1) : text
  } finally {
    await handle.close()
  }
}

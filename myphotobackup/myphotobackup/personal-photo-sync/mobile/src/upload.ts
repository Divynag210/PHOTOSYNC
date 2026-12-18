import { File, UploadType } from 'expo-file-system'
import { Asset } from 'expo-media-library'
import { ApiError, NetworkError, request } from './lib/api'
import { type MediaItem, wallClock } from './lib/dates'
import type { Connection } from './lib/pairing'

/** Sends one file unless the PC already has it. The file is streamed, never held in memory. */
export async function sendFile(
  connection: Connection,
  item: MediaItem,
  onStart: (cancel: () => void) => void,
): Promise<'sent' | 'skipped'> {
  const asset = new Asset(item.id)
  const file = new File(await asset.getUri())
  const size = file.size
  const name = item.filename || (await asset.getFilename())
  const query = [
    ['name', name],
    ['size', String(size)],
    ['taken', wallClock(item.takenAt)],
    ['video', item.video ? '1' : '0'],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value!)}`)
    .join('&')

  const { token, url } = connection
  const { exists } = await request<{ exists: boolean }>(url, `/device/files?${query}`, { token })
  if (exists) return 'skipped'

  const task = file.createUploadTask(`${url}/api/v1/device/files?${query}`, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
  })
  onStart(() => task.cancel())
  let result
  try {
    result = await task.uploadAsync()
  } catch {
    throw new NetworkError('The connection to the PC was lost.')
  }
  if (result.status !== 200) {
    let message = `The PC answered ${result.status}.`
    try {
      message = JSON.parse(result.body).message || message
    } catch {
      // Not our server's answer.
    }
    throw new ApiError(result.status, message)
  }
  return 'sent'
}

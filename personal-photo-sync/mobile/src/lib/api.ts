/** The phone's side of docs/API.md. */

export interface DeviceRecord {
  id: number
  uuid: string
  name: string
  platform: 'android' | 'ios'
}

export interface Manifest {
  groups: { year: number; count: number; bytes: number }[]
}

export type PairingStatus =
  | { status: 'pending' | 'rejected' | 'cancelled' | 'completed' | 'expired' }
  | { status: 'approved'; access_token: string; device: DeviceRecord }

/** The server answered, but refused. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/** No usable answer from the server. */
export class NetworkError extends Error {}

interface Options {
  method?: 'GET' | 'POST' | 'DELETE'
  body?: unknown
  token?: string
  timeoutMs?: number
}

export async function request<T>(base: string, path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, token, timeoutMs = 15_000 } = options
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), timeoutMs)
  let response: Response
  let text: string
  try {
    response = await fetch(`${base}/api/v1${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abort.signal,
    })
    text = await response.text()
  } catch {
    throw new NetworkError('The PC cannot be reached. Check that Photo Sync is running and both are on the same Wi-Fi or hotspot.')
  } finally {
    clearTimeout(timer)
  }

  let json: unknown
  try {
    json = text ? JSON.parse(text) : undefined
  } catch {
    json = undefined
  }
  if (!response.ok) {
    const message = (json as { message?: string } | undefined)?.message
    throw new ApiError(response.status, message || `The server answered ${response.status}.`)
  }
  // A captive portal or a router page is not our server.
  if (response.status !== 204 && (typeof json !== 'object' || json === null)) {
    throw new NetworkError('Something other than Photo Sync answered at this address.')
  }
  return json as T
}

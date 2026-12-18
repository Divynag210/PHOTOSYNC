export interface ServerStatus {
  running: boolean
  /** Human-readable detail: ready, or what went wrong. */
  message: string
  /** Addresses a phone on the same network can use. */
  addresses: string[]
}

export type LogSource = 'app'

export interface Api {
  getStatus(): Promise<ServerStatus>
  setServer(run: boolean): Promise<void>
  readLog(source: LogSource): Promise<string>
  openLogsFolder(): Promise<void>

  getStats(): Promise<Stats>
  getGroups(deviceId?: number): Promise<YearGroup[]>
  getPhotos(filter: PhotoFilter): Promise<PhotoPage>
  openPhoto(id: number): Promise<void>
  showPhotoInFolder(id: number): Promise<void>
  onLibraryChanged(listener: () => void): () => void

  getStorage(): Promise<StorageInfo>
  /** Opens a folder picker. Null when cancelled. */
  chooseFolder(): Promise<string | null>
  setStorage(path: string): Promise<StorageInfo>

  createPairing(): Promise<PairingOffer>
  getPairing(id: string): Promise<PairingStatus>
  approvePairing(id: string): Promise<PairingStatus>
  rejectPairing(id: string): Promise<PairingStatus>
  cancelPairing(id: string): Promise<void>
  revokeDevice(id: number): Promise<void>
}

export interface PairingOffer {
  id: string
  /** The text inside the QR code. */
  code: string
  /** The QR code as a data: URL. */
  qr: string
  expiresAt: string
}

export interface PairingStatus {
  id: string
  status: 'pending' | 'claimed' | 'approved' | 'rejected' | 'completed' | 'cancelled' | 'expired'
  device_name: string | null
  platform: 'android' | 'ios' | null
  verification_code: string | null
  expires_at: string
}

export interface DeviceSummary {
  id: number
  name: string
  platform: Platform
  folder: string
  count: number
  bytes: number
  pairing: 'paired' | 'revoked'
  last_seen_at: string | null
}

export interface Stats {
  photos: number
  videos: number
  bytes: number
  last_backup_at: string | null
  devices: DeviceSummary[]
}

export interface YearGroup {
  year: number
  count: number
  bytes: number
  months: { month: number; count: number; videos: number; bytes: number }[]
}

export interface PhotoItem {
  id: number
  device_id: number
  filename: string
  media_type: 'photo' | 'video'
  size: number
  captured_at: string
}

export interface PhotoFilter {
  year?: number
  month?: number
  type?: 'photo' | 'video'
  device_id?: number
  page?: number
}

export interface PhotoPage {
  data: PhotoItem[]
  page: number
  last_page: number
  total: number
}

export interface StorageInfo {
  path: string
  ok: boolean
  free_bytes: number | null
}

export type Platform = 'android' | 'ios' | 'other'

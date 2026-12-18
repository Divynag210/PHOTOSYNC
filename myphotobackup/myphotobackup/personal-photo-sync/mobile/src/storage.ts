import * as Crypto from 'expo-crypto'
import { File, Paths } from 'expo-file-system'
import * as SecureStore from 'expo-secure-store'
import type { Connection } from './lib/pairing'
import type { Selection } from './lib/selection'

const CONNECTION = 'connection'
const CLIENT_UUID = 'client_uuid'

/** The token lives in the Keystore / Keychain, never in a plain file. */
export async function loadConnection(): Promise<Connection | null> {
  try {
    const saved = await SecureStore.getItemAsync(CONNECTION)
    return saved ? (JSON.parse(saved) as Connection) : null
  } catch {
    // Unreadable after a restore to another phone: pairing again fixes it.
    return null
  }
}

export async function saveConnection(connection: Connection | null): Promise<void> {
  if (connection) await SecureStore.setItemAsync(CONNECTION, JSON.stringify(connection))
  else await SecureStore.deleteItemAsync(CONNECTION)
}

/** Generated once, so the PC recognises this phone when it pairs again. */
export async function clientUuid(): Promise<string> {
  let uuid = await SecureStore.getItemAsync(CLIENT_UUID)
  if (!uuid) {
    uuid = Crypto.randomUUID()
    await SecureStore.setItemAsync(CLIENT_UUID, uuid)
  }
  return uuid
}

const selectionFile = () => new File(Paths.document, 'selection.json')

export async function loadSelection(): Promise<Selection> {
  try {
    const file = selectionFile()
    return new Set(file.exists ? (JSON.parse(await file.text()) as string[]) : [])
  } catch {
    return new Set()
  }
}

export async function saveSelection(selection: Selection): Promise<void> {
  const file = selectionFile()
  if (!file.exists) file.create()
  await file.write(JSON.stringify([...selection]))
}

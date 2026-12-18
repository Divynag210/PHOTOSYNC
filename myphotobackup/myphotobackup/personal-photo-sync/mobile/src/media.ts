import { AssetField, getPermissionsAsync, MediaType, Query, requestPermissionsAsync } from 'expo-media-library'
import type { MediaItem } from './lib/dates'

export type Access = 'all' | 'limited' | 'none'

const PAGE = 2_000

/** `ask` shows the system prompt if the person has not decided yet. */
export async function photoAccess(ask: boolean): Promise<Access> {
  const check = ask ? requestPermissionsAsync : getPermissionsAsync
  const permission = await check(false, ['photo', 'video'])
  if (permission.accessPrivileges === 'limited') return 'limited'
  return permission.granted ? 'all' : 'none'
}

/** Every photo and video the app may see. Reads the index only, not the files. */
export async function loadLibrary(): Promise<MediaItem[]> {
  const items: MediaItem[] = []
  for (let offset = 0; ; offset += PAGE) {
    const page = await new Query()
      .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
      .orderBy({ key: AssetField.CREATION_TIME, ascending: false })
      .orderBy({ key: AssetField.MODIFICATION_TIME, ascending: false })
      .limit(PAGE)
      .offset(offset)
      .exeForMetadata()

    for (const asset of page) {
      items.push({
        id: asset.id,
        filename: asset.filename ?? '',
        video: asset.mediaType === MediaType.VIDEO,
        // Android records no capture date for many downloads and chat images.
        takenAt: asset.creationTime || asset.modificationTime || null,
      })
    }
    if (page.length < PAGE) return items
  }
}

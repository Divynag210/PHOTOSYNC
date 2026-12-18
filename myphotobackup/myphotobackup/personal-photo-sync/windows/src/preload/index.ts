import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/types'

const api: Api = {
  getStatus: () => ipcRenderer.invoke('server:status'),
  setServer: (run) => ipcRenderer.invoke('server:set', run),
  readLog: (source) => ipcRenderer.invoke('logs:read', source),
  openLogsFolder: () => ipcRenderer.invoke('logs:open'),

  getStats: () => ipcRenderer.invoke('library:stats'),
  getGroups: (deviceId) => ipcRenderer.invoke('library:groups', deviceId),
  getPhotos: (filter) => ipcRenderer.invoke('library:photos', filter),
  openPhoto: (id) => ipcRenderer.invoke('library:open', id),
  showPhotoInFolder: (id) => ipcRenderer.invoke('library:show', id),
  onLibraryChanged(listener) {
    const handler = () => listener()
    ipcRenderer.on('library:changed', handler)
    return () => ipcRenderer.removeListener('library:changed', handler)
  },

  getStorage: () => ipcRenderer.invoke('storage:get'),
  setStorage: (path) => ipcRenderer.invoke('storage:set', path),
  chooseFolder: () => ipcRenderer.invoke('folder:choose'),

  createPairing: () => ipcRenderer.invoke('pairing:create'),
  getPairing: (id) => ipcRenderer.invoke('pairing:status', id),
  approvePairing: (id) => ipcRenderer.invoke('pairing:approve', id),
  rejectPairing: (id) => ipcRenderer.invoke('pairing:reject', id),
  cancelPairing: (id) => ipcRenderer.invoke('pairing:cancel', id),
  revokeDevice: (id) => ipcRenderer.invoke('devices:revoke', id),
}

contextBridge.exposeInMainWorld('api', api)

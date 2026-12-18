import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, protocol, shell, Tray } from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { LogSource, PhotoFilter, ServerStatus } from '../shared/types'
import { createIcon } from './icon'
import { localAddresses } from './lan'
import { createLibrary } from './library'
import { createLogger, tail } from './logger'
import { createOffer } from './pairing'
import { removeStaleParts } from './files'
import { API_PORT, createSyncServer } from './server'
import { createStore } from './store'

const MEDIA_SCHEME = 'pps-media'
const here = dirname(fileURLToPath(import.meta.url))

// Lets tests run without touching the real settings and logs.
if (process.env.PPS_USER_DATA) app.setPath('userData', process.env.PPS_USER_DATA)

let window: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false

function main(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true } }])
  const logger = createLogger(join(app.getPath('userData'), 'logs'))
  logger.write(`App ${app.getVersion()} starting.`)
  const store = createStore(join(app.getPath('userData'), 'library'), process.env.PPS_STORAGE ?? 'D:\\PhotoBackup')
  const library = createLibrary(store)
  const phoneAddresses = () => localAddresses().map((address) => `http://${address}:${API_PORT}`)
  const server = createSyncServer(store, logger.write, () => send('library:changed', null), phoneAddresses)

  // Folders the user picked in a dialog. The window cannot name any other.
  let chosen = ''
  let failure: string | null = null

  function status(): ServerStatus {
    const running = server.listening()
    const addresses = running ? phoneAddresses() : []
    const message = !running
      ? (failure ?? 'Server is stopped.')
      : addresses.length
        ? 'Ready for phones on the same Wi-Fi or hotspot.'
        : 'This PC is not on a network. Join a Wi-Fi network or a hotspot.'
    return { running, message, addresses }
  }

  function send(channel: string, payload: unknown): void {
    if (window && !window.isDestroyed()) window.webContents.send(channel, payload)
  }

  async function setRunning(run: boolean): Promise<void> {
    failure = null
    try {
      if (run && !server.listening()) {
        removeStaleParts(store.storagePath())
        await server.start()
        logger.write(`Listening on port ${API_PORT}.`)
      } else if (!run) {
        await server.stop()
        logger.write('Server stopped.')
      }
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
      logger.write(`Server: ${failure}`)
    }
    updateTray()
  }

  async function openLogsFolder(): Promise<void> {
    const error = await shell.openPath(dirname(logger.file))
    if (error) logger.write(`Could not open the logs folder: ${error}`)
  }

  ipcMain.handle('server:status', status)
  ipcMain.handle('server:set', (_event, run: boolean) => setRunning(run === true))
  ipcMain.handle('logs:read', (_event, _source: LogSource) => tail(logger.file))
  ipcMain.handle('logs:open', openLogsFolder)

  ipcMain.handle('library:stats', () => library.stats())
  ipcMain.handle('library:groups', (_event, deviceId?: number) => library.groups(deviceId))
  ipcMain.handle('library:photos', (_event, filter: PhotoFilter) => library.photos(filter))
  ipcMain.handle('library:open', async (_event, id: number) => {
    const path = library.pathOf(id)
    const error = path ? await shell.openPath(path) : 'Unknown photo.'
    if (error) throw new Error(error)
  })
  ipcMain.handle('library:show', (_event, id: number) => {
    const path = library.pathOf(id)
    if (path) shell.showItemInFolder(path)
  })

  ipcMain.handle('pairing:create', () => {
    const { running, addresses, message } = status()
    if (!running || !addresses.length) throw new Error(message)
    return createOffer(server.pairing.start(), addresses)
  })
  ipcMain.handle('pairing:status', (_event, id: string) => server.pairing.status(id))
  ipcMain.handle('pairing:approve', (_event, id: string) => server.pairing.decide(id, 'approved'))
  ipcMain.handle('pairing:reject', (_event, id: string) => server.pairing.decide(id, 'rejected'))
  ipcMain.handle('pairing:cancel', (_event, id: string) => server.pairing.cancel(id))
  ipcMain.handle('devices:revoke', (_event, id: number) => store.revoke(id))

  ipcMain.handle('storage:get', () => library.storage())
  ipcMain.handle('storage:set', (_event, path: string) => {
    if (path !== chosen) throw new Error('Choose the folder again.')
    return library.setStorage(path)
  })
  ipcMain.handle('folder:choose', async () => {
    const result = await dialog.showOpenDialog(window!, {
      title: 'Choose where to store backups',
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled ? null : (chosen = result.filePaths[0]!)
  })

  function showWindow(): void {
    if (window) {
      if (window.isMinimized()) window.restore()
      window.show()
      window.focus()
      return
    }
    window = new BrowserWindow({
      width: 1080,
      height: 720,
      minWidth: 760,
      minHeight: 520,
      title: 'Personal Photo Sync',
      icon: createIcon(),
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(here, '../preload/index.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    })
    // The window only ever shows our own page.
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event) => event.preventDefault())
    // Closing the window leaves the server running in the tray.
    window.on('close', (event) => {
      if (quitting) return
      event.preventDefault()
      window?.hide()
    })
    window.on('closed', () => (window = null))

    const devUrl = process.env.ELECTRON_RENDERER_URL
    if (devUrl) void window.loadURL(devUrl)
    else void window.loadFile(join(here, '../renderer/index.html'))
  }

  function updateTray(): void {
    if (!tray) return
    const { running, message } = status()
    tray.setToolTip(`Personal Photo Sync — ${message}`)
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open', click: showWindow },
        { type: 'separator' },
        { label: 'Start Server', enabled: !running, click: () => void setRunning(true) },
        { label: 'Stop Server', enabled: running, click: () => void setRunning(false) },
        { label: 'Open Logs', click: () => void openLogsFolder() },
        { type: 'separator' },
        { label: 'Quit', click: () => app.quit() },
      ]),
    )
  }

  /** Windows makes the preview, so HEIC and video need the matching codecs installed. */
  function serveThumbnails(): void {
    protocol.handle(MEDIA_SCHEME, async (request) => {
      const path = library.pathOf(Number(new URL(request.url).pathname.slice(1)))
      if (!path) return new Response(null, { status: 404 })
      try {
        const image = await nativeImage.createThumbnailFromPath(path, { width: 320, height: 320 })
        return new Response(new Uint8Array(image.toJPEG(82)), { headers: { 'Content-Type': 'image/jpeg' } })
      } catch {
        return new Response(null, { status: 404 })
      }
    })
  }

  app.on('second-instance', showWindow)
  app.on('window-all-closed', () => {}) // Keep running in the tray.
  app.on('before-quit', () => {
    quitting = true
    void server.stop()
  })

  void app.whenReady().then(async () => {
    serveThumbnails()
    tray = new Tray(createIcon())
    tray.on('click', showWindow)
    showWindow()
    await setRunning(true)
  })
}

if (app.requestSingleInstanceLock()) main()
else app.quit()

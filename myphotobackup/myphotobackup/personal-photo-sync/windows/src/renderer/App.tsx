import { useEffect, useState } from 'react'
import type { ServerStatus } from '../shared/types'
import { Dashboard } from './screens/Dashboard'
import { Devices } from './screens/Devices'
import { Gallery } from './screens/Gallery'
import { Logs } from './screens/Logs'
import { Pairing } from './screens/Pairing'
import { Storage } from './screens/Storage'

const SCREENS = {
  dashboard: 'Dashboard',
  devices: 'Device Management',
  pairing: 'QR Code Pairing',
  gallery: 'Photo Gallery',
  storage: 'Storage Settings',
  logs: 'Application Logs',
} as const
type Screen = keyof typeof SCREENS

export function App() {
  const [screen, setScreen] = useState<Screen>('dashboard')
  const [status, setStatus] = useState<ServerStatus | null>(null)
  // Bumped when files have arrived, so screens reload.
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    // Many files arrive in a row during a backup; reload at most once a second or two.
    const unsubscribe = window.api.onLibraryChanged(() => {
      timer ??= setTimeout(() => {
        timer = undefined
        setRevision((r) => r + 1)
      }, 1500)
    })
    // The PC can join or leave a network at any time.
    const refresh = () => void window.api.getStatus().then(setStatus)
    refresh()
    const poll = setInterval(refresh, 2000)
    return () => {
      unsubscribe()
      clearInterval(poll)
      clearTimeout(timer)
    }
  }, [])

  const running = status?.running === true

  return (
    <div className="layout">
      <nav>
        <h1>Photo Sync</h1>
        {Object.entries(SCREENS).map(([key, label]) => (
          <button
            key={key}
            className={key === screen ? 'nav active' : 'nav'}
            aria-current={key === screen ? 'page' : undefined}
            onClick={() => setScreen(key as Screen)}
          >
            {label}
          </button>
        ))}
      </nav>
      <main>
        <h2>{SCREENS[screen]}</h2>
        {!status ? (
          <p className="muted">Loading…</p>
        ) : screen === 'dashboard' ? (
          <Dashboard status={status} revision={revision} />
        ) : screen === 'devices' ? (
          <Devices revision={revision} onPair={() => setScreen('pairing')} />
        ) : screen === 'pairing' ? (
          <Pairing running={running} status={status} />
        ) : screen === 'gallery' ? (
          <Gallery revision={revision} />
        ) : screen === 'storage' ? (
          <Storage revision={revision} />
        ) : (
          <Logs />
        )}
      </main>
    </div>
  )
}

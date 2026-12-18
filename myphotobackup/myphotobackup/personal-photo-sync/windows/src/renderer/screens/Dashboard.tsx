import { useEffect, useState } from 'react'
import type { ServerStatus, Stats, StorageInfo } from '../../shared/types'
import { errorText, formatBytes, isOnline } from '../format'

export function Dashboard({ status, revision }: { status: ServerStatus; revision: number }) {
  const [stats, setStats] = useState<Stats | null>(null)
  const [storage, setStorage] = useState<StorageInfo | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [tick, setTick] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 5_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    Promise.all([window.api.getStats(), window.api.getStorage()]).then(
      ([nextStats, nextStorage]) => {
        setStats(nextStats)
        setStorage(nextStorage)
        setError(null)
      },
      (e) => setError(errorText(e)),
    )
  }, [revision, tick])

  return (
    <>
      <section className="card">
        <div className="status" role="status">
          <span className={`dot ${status.running ? 'running' : 'error'}`} />
          <div>
            <strong data-testid="server-state">{status.running ? 'running' : 'stopped'}</strong>
            <p className="muted">{status.message}</p>
            {status.addresses.map((address) => (
              <p key={address} data-testid="address">
                {address}
              </p>
            ))}
          </div>
        </div>
        <div className="actions">
          <button className="primary" disabled={status.running} onClick={() => void window.api.setServer(true)}>
            Start Server
          </button>
          <button disabled={!status.running} onClick={() => void window.api.setServer(false)}>
            Stop Server
          </button>
          <button onClick={() => void window.api.openLogsFolder()}>Open Logs</button>
        </div>
      </section>

      {error && <p className="warning banner">Could not read the library: {error}</p>}

      <h3>Phones</h3>
      <section className="card">
        {!stats?.devices.length ? (
          <p className="muted">No phone is paired yet. Open QR Code Pairing.</p>
        ) : (
          stats.devices.map((d) => (
            <div key={d.id} className="status">
              <span className={`dot ${isOnline(d) ? 'running' : ''}`} />
              <p>
                <strong>{d.name}</strong> — {isOnline(d) ? 'Connected' : d.pairing === 'revoked' ? 'Access revoked' : 'Not connected'}
              </p>
            </div>
          ))
        )}
      </section>

      <h3>Library</h3>
      <div className="grid">
        <Fact label="Photos" value={stats ? stats.photos.toLocaleString() : '—'} />
        <Fact label="Videos" value={stats ? stats.videos.toLocaleString() : '—'} />
        <Fact label="Storage used" value={formatBytes(stats?.bytes)} />
        <Fact label="Devices" value={stats ? String(stats.devices.length) : '—'} />
        <Fact label="Connected now" value={stats ? String(stats.devices.filter(isOnline).length) : '—'} />
        <Fact
          label="Last backup"
          value={stats?.last_backup_at ? new Date(stats.last_backup_at).toLocaleString() : stats ? 'Never' : '—'}
        />
        <Fact
          label="Storage folder"
          value={storage?.path ?? '—'}
          note={storage && !storage.ok ? 'Cannot write to this folder' : undefined}
        />
        <Fact label="Free space" value={formatBytes(storage?.free_bytes)} />
      </div>
    </>
  )
}

export function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <section className="card">
      <p className="muted">{label}</p>
      <p className="value">{value}</p>
      {note && <p className="warning">{note}</p>}
    </section>
  )
}

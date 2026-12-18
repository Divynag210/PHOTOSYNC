import { useEffect, useState } from 'react'
import type { DeviceSummary } from '../../shared/types'
import { errorText, formatBytes, isOnline } from '../format'

const PLATFORMS = { android: 'Android', ios: 'iPhone', other: 'Other' }
const STATUS = { paired: 'Paired', revoked: 'Access revoked' }

export function Devices({ revision, onPair }: { revision: number; onPair(): void }) {
  const [devices, setDevices] = useState<DeviceSummary[] | null>(null)
  const [confirm, setConfirm] = useState<DeviceSummary | null>(null)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const load = () =>
      window.api.getStats().then(
        (stats) => {
          setDevices(stats.devices)
          setError(null)
        },
        (e) => setError(errorText(e)),
      )
    void load()
    const timer = setInterval(load, 5_000)
    return () => clearInterval(timer)
  }, [revision, reload])

  async function revoke() {
    try {
      await window.api.revokeDevice(confirm!.id)
      setReload((n) => n + 1)
    } catch (e) {
      setError(errorText(e))
    }
    setConfirm(null)
  }

  return (
    <>
      <div className="actions">
        <button className="primary" onClick={onPair}>
          Pair a device
        </button>
      </div>
      {error && <p className="warning banner">{error}</p>}
      {confirm && (
        <div className="card confirm" role="alertdialog" aria-label="Confirm revoke">
          <span>
            Revoke access for <strong>{confirm.name}</strong>? It must pair again to sync. Its backed-up files are kept.
          </span>
          <button className="primary" onClick={() => void revoke()}>
            Revoke access
          </button>
          <button onClick={() => setConfirm(null)}>Cancel</button>
        </div>
      )}
      <h3>Devices</h3>
      {devices === null ? (
        <p className="muted">Loading…</p>
      ) : devices.length === 0 ? (
        <p className="muted">No devices yet.</p>
      ) : (
        <table className="card">
          <thead>
            <tr>
              <th>Name</th>
              <th>Type</th>
              <th>Status</th>
              <th>Last seen</th>
              <th>Files</th>
              <th>Size</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {devices.map((d) => (
              <tr key={d.id}>
                <td>{d.name}</td>
                <td>{PLATFORMS[d.platform]}</td>
                <td>{isOnline(d) ? 'Connected' : STATUS[d.pairing]}</td>
                <td>{d.last_seen_at ? new Date(d.last_seen_at).toLocaleString() : '—'}</td>
                <td>{d.count.toLocaleString()}</td>
                <td>{formatBytes(d.bytes)}</td>
                <td>{d.pairing === 'paired' && <button onClick={() => setConfirm(d)}>Revoke</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

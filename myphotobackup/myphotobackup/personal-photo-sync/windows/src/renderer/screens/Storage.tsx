import { useEffect, useState } from 'react'
import type { Stats, StorageInfo } from '../../shared/types'
import { errorText, formatBytes } from '../format'
import { Fact } from './Dashboard'

export function Storage({ revision }: { revision: number }) {
  const [storage, setStorage] = useState<StorageInfo | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([window.api.getStorage(), window.api.getStats()]).then(
      ([nextStorage, nextStats]) => {
        setStorage(nextStorage)
        setStats(nextStats)
      },
      (e) => setError(errorText(e)),
    )
  }, [revision])

  async function apply() {
    try {
      setStorage(await window.api.setStorage(pending!))
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
    setPending(null)
  }

  return (
    <>
      <section className="card">
        <p className="muted">New backups are stored in</p>
        <p className="value" data-testid="storage-path">{storage?.path ?? '—'}</p>
        {storage && !storage.ok && <p className="warning">This folder cannot be written to.</p>}
        <div className="actions">
          <button
            onClick={async () => {
              const chosen = await window.api.chooseFolder()
              if (chosen) setPending(chosen)
            }}
          >
            Change folder…
          </button>
        </div>
        {pending && (
          <div className="confirm" role="alertdialog" aria-label="Confirm storage folder">
            <span>
              Store new backups in <strong>{pending}</strong>? Files already backed up stay where they are.
            </span>
            <button className="primary" onClick={() => void apply()}>
              Use this folder
            </button>
            <button onClick={() => setPending(null)}>Cancel</button>
          </div>
        )}
        {error && <p className="warning">{error}</p>}
      </section>

      <div className="grid">
        <Fact label="Used by backups" value={formatBytes(stats?.bytes)} />
        <Fact label="Free on this drive" value={formatBytes(storage?.free_bytes)} />
      </div>

      <h3>By device</h3>
      {stats?.devices.length ? (
        <table className="card">
          <thead>
            <tr>
              <th>Device</th>
              <th>Folder</th>
              <th>Files</th>
              <th>Size</th>
            </tr>
          </thead>
          <tbody>
            {stats.devices.map((d) => (
              <tr key={d.id}>
                <td>{d.name}</td>
                <td>{d.folder}</td>
                <td>{d.count.toLocaleString()}</td>
                <td>{formatBytes(d.bytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">Nothing has been backed up yet.</p>
      )}
    </>
  )
}

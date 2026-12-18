import { Fragment, useEffect, useState } from 'react'
import type { PhotoFilter, PhotoItem, Stats, YearGroup } from '../../shared/types'
import { errorText, formatBytes, formatCaptured, monthName } from '../format'

interface Props {
  revision: number
}

export function Gallery({ revision }: Props) {
  const [filter, setFilter] = useState<PhotoFilter>({})
  const [groups, setGroups] = useState<YearGroup[]>([])
  const [devices, setDevices] = useState<Stats['devices']>([])
  const [photos, setPhotos] = useState<PhotoItem[] | null>(null)
  const [page, setPage] = useState({ current: 1, last: 1, total: 0 })
  const [selected, setSelected] = useState<PhotoItem | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    Promise.all([window.api.getGroups(filter.device_id), window.api.getStats(), window.api.getPhotos(filter)]).then(
      ([nextGroups, stats, result]) => {
        if (!current) return
        setGroups(nextGroups)
        setDevices(stats.devices)
        setPhotos(result.data)
        setPage({ current: result.page, last: result.last_page, total: result.total })
        setError(null)
      },
      (e) => current && setError(errorText(e)),
    )
    return () => {
      current = false
    }
  }, [filter, revision])

  async function loadMore() {
    try {
      const result = await window.api.getPhotos({ ...filter, page: page.current + 1 })
      setPhotos((existing) => [...(existing ?? []), ...result.data])
      setPage({ current: result.page, last: result.last_page, total: result.total })
    } catch (e) {
      setError(errorText(e))
    }
  }

  const open = (action: Promise<void>) => action.catch((e) => setError(errorText(e)))

  const isPicked = (year?: number, month?: number) => filter.year === year && filter.month === month
  const pick = (year?: number, month?: number) => setFilter((f) => ({ ...f, year, month }))

  return (
    <div className="gallery">
      <div className="actions">
        <select
          aria-label="Media type"
          value={filter.type ?? ''}
          onChange={(e) => setFilter((f) => ({ ...f, type: (e.target.value || undefined) as PhotoFilter['type'] }))}
        >
          <option value="">Photos and videos</option>
          <option value="photo">Photos</option>
          <option value="video">Videos</option>
        </select>
        <select
          aria-label="Device"
          value={filter.device_id ?? ''}
          onChange={(e) => setFilter((f) => ({ type: f.type, device_id: Number(e.target.value) || undefined }))}
        >
          <option value="">All devices</option>
          {devices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="warning banner">{error}</p>}

      <div className="browser">
        <aside aria-label="Dates">
          <button className={isPicked() ? 'nav active' : 'nav'} onClick={() => pick()}>
            All dates
          </button>
          {groups.map((y) => (
            <Fragment key={y.year}>
              <button className={isPicked(y.year) ? 'nav active' : 'nav'} onClick={() => pick(y.year)}>
                <strong>{y.year}</strong> <span className="muted">{y.count}</span>
              </button>
              {y.months.map((m) => (
                <button
                  key={m.month}
                  className={`nav month ${isPicked(y.year, m.month) ? 'active' : ''}`}
                  onClick={() => pick(y.year, m.month)}
                >
                  {monthName(m.month)} <span className="muted">{m.count}</span>
                </button>
              ))}
            </Fragment>
          ))}
        </aside>

        <div className="results">
          {photos === null ? (
            <p className="muted">Loading…</p>
          ) : photos.length === 0 ? (
            <p className="muted">No photos or videos here yet. Back up from your phone to add some.</p>
          ) : (
            <>
              <div className="tiles">
                {photos.map((p, i) => (
                  <Fragment key={p.id}>
                    {p.captured_at.slice(0, 7) !== photos[i - 1]?.captured_at.slice(0, 7) && (
                      <h3>
                        {monthName(Number(p.captured_at.slice(5, 7)))} {p.captured_at.slice(0, 4)}
                      </h3>
                    )}
                    <Tile
                      photo={p}
                      selected={selected?.id === p.id}
                      onSelect={() => setSelected(p)}
                      onOpen={() => open(window.api.openPhoto(p.id))}
                    />
                  </Fragment>
                ))}
              </div>
              <p className="muted">
                Showing {photos.length} of {page.total}
              </p>
              {page.current < page.last && <button onClick={() => void loadMore()}>Load more</button>}
            </>
          )}
        </div>
      </div>

      {selected && (
        <section className="card details" aria-label="Selected file">
          <div>
            <strong>{selected.filename}</strong>
            <p className="muted">
              {formatCaptured(selected.captured_at)}
              {' '}· {formatBytes(selected.size)}
            </p>
          </div>
          <button onClick={() => open(window.api.openPhoto(selected.id))}>Open</button>
          <button onClick={() => open(window.api.showPhotoInFolder(selected.id))}>Show in folder</button>
          <button onClick={() => setSelected(null)}>Close</button>
        </section>
      )}
    </div>
  )
}

function Tile({ photo, selected, onSelect, onOpen }: { photo: PhotoItem; selected: boolean; onSelect(): void; onOpen(): void }) {
  const [broken, setBroken] = useState(false)

  return (
    <button className={selected ? 'tile selected' : 'tile'} aria-pressed={selected} title={photo.filename} onClick={onSelect} onDoubleClick={onOpen}>
      {broken ? (
        <span className="placeholder">{photo.filename.split('.').pop()?.toUpperCase()}: no preview</span>
      ) : (
        <img src={`pps-media://thumb/${photo.id}`} alt={photo.filename} loading="lazy" onError={() => setBroken(true)} />
      )}
      {photo.media_type === 'video' && <span className="badge">▶</span>}
    </button>
  )
}

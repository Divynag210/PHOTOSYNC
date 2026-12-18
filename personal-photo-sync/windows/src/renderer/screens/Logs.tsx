import { useCallback, useEffect, useRef, useState } from 'react'

export function Logs() {
  const [text, setText] = useState<string | null>(null)
  const view = useRef<HTMLPreElement>(null)

  const load = useCallback(async () => setText(await window.api.readLog('app')), [])

  useEffect(() => {
    void load()
    const timer = setInterval(load, 3_000)
    return () => clearInterval(timer)
  }, [load])

  useEffect(() => {
    view.current?.scrollTo(0, view.current.scrollHeight)
  }, [text])

  return (
    <section className="card logs">
      <div className="actions">
        <button onClick={() => void load()}>Refresh</button>
        <button onClick={() => void window.api.openLogsFolder()}>Open Logs Folder</button>
      </div>
      {text === null ? (
        <p className="muted">Loading…</p>
      ) : text ? (
        <pre ref={view}>{text}</pre>
      ) : (
        <p className="muted">Nothing has been logged yet.</p>
      )}
    </section>
  )
}

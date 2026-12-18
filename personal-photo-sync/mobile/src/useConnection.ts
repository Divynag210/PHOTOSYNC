import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { localAddresses } from '../modules/local-addresses'
import { ApiError, request } from './lib/api'
import { locate } from './lib/connection'
import type { Connection } from './lib/pairing'
import { loadConnection, saveConnection } from './storage'

export type Status = 'loading' | 'unpaired' | 'searching' | 'connected' | 'offline'

const CHECK_MS = 5_000
/** Asking a whole network for the PC is heavier, so it is done less often. */
const SEARCH_MS = 30_000

export interface Link {
  status: Status
  connection: Connection | null
  /** Set when the PC has withdrawn this phone. */
  notice: string | null
  setConnection(next: Connection | null): Promise<void>
  /** Looks for the PC now, searching the network if need be. */
  check(): Promise<void>
}

/** The one pairing, kept across launches, and whether the PC can be reached right now. */
export function useConnection(): Link {
  const [connection, setState] = useState<Connection | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [notice, setNotice] = useState<string | null>(null)
  const current = useRef<Connection | null>(null)
  const busy = useRef(false)
  const searched = useRef(0)

  const apply = useCallback(async (next: Connection | null) => {
    current.current = next
    setState(next)
    await saveConnection(next)
  }, [])

  const run = useCallback(
    async (searchNow: boolean) => {
      const paired = current.current
      if (!paired || busy.current) return
      busy.current = true
      try {
        const search = searchNow || Date.now() - searched.current > SEARCH_MS
        let found = await locate(paired, [], false)
        if (!found && search) {
          setStatus('searching')
          searched.current = Date.now()
          found = await locate(paired, localAddresses(), true)
        }
        // Unpaired or paired again while we were looking.
        if (current.current !== paired) return
        if (!found) return setStatus('offline')
        await request(found.url, '/device', { token: found.token })
        if (current.current !== paired) return
        if (found.url !== paired.url || found.urls.join() !== paired.urls.join()) await apply(found)
        setStatus('connected')
      } catch (error) {
        if (current.current !== paired) return
        if (error instanceof ApiError && error.status === 401) {
          await apply(null)
          setStatus('unpaired')
          setNotice('The PC no longer recognises this phone. Pair it again.')
        } else {
          setStatus('offline')
        }
      } finally {
        busy.current = false
      }
    },
    [apply],
  )

  const setConnection = useCallback(
    async (next: Connection | null) => {
      setNotice(null)
      await apply(next)
      setStatus(next ? 'connected' : 'unpaired')
    },
    [apply],
  )

  useEffect(() => {
    void loadConnection().then((saved) => {
      // A pairing saved by the earlier version cannot be used.
      const usable = saved?.serverId ? saved : null
      current.current = usable
      setState(usable)
      setStatus(usable ? 'searching' : 'unpaired')
      void run(false)
    })
    const timer = setInterval(() => AppState.currentState === 'active' && void run(false), CHECK_MS)
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run(false)
    })
    return () => {
      clearInterval(timer)
      subscription.remove()
    }
  }, [run])

  const check = useCallback(() => run(true), [run])

  return { status, connection, notice, setConnection, check }
}

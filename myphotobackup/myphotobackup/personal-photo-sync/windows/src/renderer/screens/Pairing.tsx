import { useEffect, useState } from 'react'
import type { PairingOffer, PairingStatus, ServerStatus } from '../../shared/types'
import { errorText } from '../format'

interface Props {
  running: boolean
  status: ServerStatus
}

export function Pairing({ running, status: server }: Props) {
  const [offer, setOffer] = useState<PairingOffer | null>(null)
  const [status, setStatus] = useState<PairingStatus | null>(null)
  const [now, setNow] = useState(Date.now())
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const state = status?.status ?? 'pending'
  const waiting = offer !== null && (state === 'pending' || state === 'claimed' || state === 'approved')

  useEffect(() => {
    if (!offer || !waiting) return
    // An answer that arrives late, for a code no longer shown, is ignored.
    let current = true
    const timer = setInterval(() => {
      setNow(Date.now())
      window.api.getPairing(offer.id).then(
        (next) => current && setStatus(next),
        (e) => current && setError(errorText(e)),
      )
    }, 1500)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [offer, waiting])

  // A code that is no longer on screen must stop working.
  useEffect(() => () => void (offer && window.api.cancelPairing(offer.id).catch(() => {})), [offer])

  async function newCode() {
    try {
      setOffer(null)
      setStatus(null)
      setCopied(false)
      setNow(Date.now())
      setOffer(await window.api.createPairing())
      setError(null)
    } catch (e) {
      setOffer(null)
      setError(errorText(e))
    }
  }

  async function decide(action: (id: string) => Promise<PairingStatus>) {
    try {
      setStatus(await action(offer!.id))
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }

  if (!running || !server.addresses.length) return <p className="muted">{server.message}</p>

  const expiresAt = status ? status.expires_at : offer?.expiresAt
  const seconds = expiresAt ? Math.max(0, Math.round((Date.parse(expiresAt) - now) / 1000)) : 0

  return (
    <section className="card pairing">
      {!offer ? (
        <>
          <p>Connect the phone to the same Wi-Fi or hotspot as this PC, show a code, then scan it in the Photo Sync app.</p>
          <button className="primary" onClick={() => void newCode()}>
            Show pairing code
          </button>
        </>
      ) : state === 'pending' && seconds > 0 ? (
        <>
          <img src={offer.qr} alt="Pairing QR code" width={320} height={320} />
          <p className="muted">
            Waiting for a phone. Expires in {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}.
          </p>
          <div className="actions">
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(offer.code)
                setCopied(true)
              }}
            >
              {copied ? 'Copied' : 'Copy pairing code'}
            </button>
            <button onClick={() => setOffer(null)}>Cancel</button>
          </div>
        </>
      ) : state === 'claimed' ? (
        <div role="alertdialog" aria-label="Approve pairing">
          <p>
            <strong>{status!.device_name}</strong> ({status!.platform === 'ios' ? 'iPhone' : 'Android'}) wants to pair.
          </p>
          <p>Approve only if your phone shows this number:</p>
          <p className="code" data-testid="verification-code">
            {status!.verification_code}
          </p>
          <div className="actions">
            <button className="primary" onClick={() => void decide(window.api.approvePairing)}>
              Approve
            </button>
            <button onClick={() => void decide(window.api.rejectPairing)}>Reject</button>
          </div>
        </div>
      ) : (
        <>
          <p data-testid="pairing-result">
            {state === 'approved'
              ? 'Approved. Waiting for the phone to finish…'
              : state === 'completed'
                ? `${status!.device_name} is paired.`
                : state === 'rejected'
                  ? 'The request was rejected.'
                  : 'This code has expired.'}
          </p>
          <button className="primary" onClick={() => void newCode()}>
            Show a new code
          </button>
        </>
      )}
      {error && <p className="warning">{error}</p>}
    </section>
  )
}

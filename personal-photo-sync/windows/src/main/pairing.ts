import QRCode from 'qrcode'
import type { PairingOffer } from '../shared/types'

/**
 * What the QR code carries: where the server is and a short-lived, one-time
 * secret. Never a lasting credential.
 */
export async function createOffer(
  session: { id: string; secret: string; expires_at: string },
  urls: string[],
): Promise<PairingOffer> {
  const code = JSON.stringify({ v: 1, type: 'pps-pair', urls, session: session.id, secret: session.secret })
  return {
    id: session.id,
    code,
    qr: await QRCode.toDataURL(code, { errorCorrectionLevel: 'M', margin: 4, width: 320 }),
    expiresAt: session.expires_at,
  }
}

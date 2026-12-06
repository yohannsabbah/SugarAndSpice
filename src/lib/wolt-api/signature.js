import 'server-only'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

// Wolt signs each webhook body with HMAC-SHA256 using the secret we gave
// them, and sends the hex digest in the WOLT-SIGNATURE header.
export function verifyWoltSignature(rawBody, header, secret) {
  if (!secret || typeof header !== 'string') return false
  const given = header.trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(given)) return false
  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest()
  return timingSafeEqual(expected, Buffer.from(given, 'hex'))
}

// Dedupe key for a notification. Order, courier and review notifications
// carry an id; venue events do not, so those use a hash of the exact body.
export function eventKey(notification, rawBody) {
  if (notification && typeof notification.id === 'string' && notification.id) return notification.id
  return `sha256:${createHash('sha256').update(rawBody, 'utf8').digest('hex')}`
}

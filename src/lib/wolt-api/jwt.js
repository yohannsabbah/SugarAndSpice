import 'server-only'

// Reads the payload of a JWT without checking its signature. We only call
// this on tokens we just received from Wolt's auth service over TLS.
export function decodeJwtPayload(token) {
  const part = String(token).split('.')[1]
  if (!part) throw new Error('Not a JWT')
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))
}

// The Wolt venue the token was issued for (claim integration.venue_id).
export function venueIdFromAccessToken(token) {
  try {
    return decodeJwtPayload(token)?.integration?.venue_id ?? null
  } catch {
    return null
  }
}

// The integration id from the same claim, kept for support requests.
export function integrationIdFromAccessToken(token) {
  try {
    return decodeJwtPayload(token)?.integration?.id ?? null
  } catch {
    return null
  }
}

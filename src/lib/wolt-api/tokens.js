import 'server-only'
import { woltUrls } from './config.js'
import { venueIdFromAccessToken, integrationIdFromAccessToken } from './jwt.js'

// Token lifecycle for the Wolt partner API.
//
// Access tokens live 1 hour. Refresh tokens live 30 days and work ONCE: each
// refresh returns a new pair, and sending a used refresh token makes Wolt
// revoke everything (the venue must then be reset by Wolt by hand). So only
// one caller at a time may refresh. The store's claimRefreshLock is a
// compare-and-set on (refresh_obtained_at, lock IS NULL): the winner
// refreshes, everyone else waits for the new row. refresh_obtained_at stands
// in for the refresh token so the token never appears in a query string.
//
// Whenever we cannot know whether Wolt already rotated the pair (a timeout,
// a lock left behind by a crashed request, new tokens we failed to save),
// the row is marked broken. Reconnecting is a click; re-sending a used
// refresh token makes Wolt revoke the venue until Wolt resets it by hand.
//
// Dependencies are injected (store, fetchImpl, now, sleep) so the check
// script can run two callers against a fake store and prove only one
// refresh call happens.

const EARLY_REFRESH_MS = 60_000
const LOCK_MS = 30_000
const POLL_MS = 500
const POLL_LIMIT_MS = 10_000
const SAVE_ATTEMPTS = 3

export class WoltNotConnectedError extends Error {
  constructor(message = 'Wolt is not connected. Connect it from the admin Wolt page.') {
    super(message)
    this.name = 'WoltNotConnectedError'
  }
}

export class WoltTokenError extends Error {
  constructor(message, { status, permanent, ambiguous = false }) {
    super(message)
    this.name = 'WoltTokenError'
    this.status = status
    this.permanent = permanent
    // true when Wolt may have processed the request (we never saw the answer)
    this.ambiguous = ambiguous
  }
}

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms))
const iso = (ms) => new Date(ms).toISOString()

// One call to Wolt's token endpoint. Error messages carry Wolt's error code
// and description only, never a token.
async function tokenRequest(form, { fetchImpl = fetch } = {}) {
  const basic = Buffer.from(`${process.env.WOLT_CLIENT_ID}:${process.env.WOLT_CLIENT_SECRET}`).toString('base64')
  let res
  try {
    res = await fetchImpl(woltUrls().token, {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(10_000),
    })
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError'
    throw new WoltTokenError(`Wolt token request ${timedOut ? 'timed out' : `failed: ${e.message}`}`, {
      status: 0,
      permanent: false,
      ambiguous: timedOut,
    })
  }
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch {}
  if (!res.ok) {
    const what = json?.error ? `${json.error}${json.error_description ? `: ${json.error_description}` : ''}` : `HTTP ${res.status}`
    // 400/401: the grant itself was refused (used, expired or revoked token).
    // Anything else (5xx, 429) is worth trying again later.
    throw new WoltTokenError(`Wolt refused the token request (${what})`, {
      status: res.status,
      permanent: res.status === 400 || res.status === 401,
    })
  }
  if (!json?.access_token || !json?.refresh_token) {
    throw new WoltTokenError('Wolt token response had no tokens', { status: res.status, permanent: false })
  }
  return json
}

function toTokenRow(json, nowMs) {
  return {
    access_token: json.access_token,
    access_expires_at: iso(nowMs + Number(json.expires_in || 3600) * 1000),
    refresh_token: json.refresh_token,
    refresh_obtained_at: iso(nowMs),
  }
}

// First exchange after the owner approves the venue on Wolt.
export async function exchangeCode(code, { fetchImpl = fetch, now = Date.now } = {}) {
  const json = await tokenRequest(
    { grant_type: 'authorization_code', code, redirect_uri: process.env.WOLT_REDIRECT_URL },
    { fetchImpl }
  )
  const venueId = venueIdFromAccessToken(json.access_token)
  if (!venueId) throw new WoltTokenError('Wolt access token has no venue id', { status: 200, permanent: true })
  return {
    venue_id: venueId,
    integration_id: integrationIdFromAccessToken(json.access_token),
    environment: woltUrls().env,
    status: 'active',
    last_error: null,
    refresh_lock_until: null,
    ...toTokenRow(json, now()),
  }
}

async function saveWithRetry(store, venueId, tokens, sleep) {
  let lastErr
  for (let i = 0; i < SAVE_ATTEMPTS; i++) {
    try {
      await store.saveTokens(venueId, tokens)
      return
    } catch (e) {
      lastErr = e
      if (i < SAVE_ATTEMPTS - 1) await sleep(200)
    }
  }
  // Wolt already rotated the pair, so the stored refresh token is now dead.
  // Mark the row broken so nobody sends it again.
  console.error('Wolt: new tokens could not be saved; the venue must be reconnected.', lastErr?.message)
  for (let i = 0; i < SAVE_ATTEMPTS; i++) {
    try {
      await store.markBroken(venueId, 'New Wolt tokens could not be saved. Reconnect Wolt.')
      break
    } catch {
      if (i < SAVE_ATTEMPTS - 1) await sleep(200)
    }
  }
  throw lastErr
}

// A valid access token for the connected venue, refreshing it when needed.
export async function getAccessToken({
  store,
  fetchImpl = fetch,
  now = Date.now,
  sleep = defaultSleep,
  force = false,
}) {
  const row = await store.readConnection()
  if (!row) throw new WoltNotConnectedError()
  if (row.status === 'broken') throw new WoltNotConnectedError(`Wolt connection is broken: ${row.last_error || 'reconnect it'}`)

  if (!force && Date.parse(row.access_expires_at) - now() > EARLY_REFRESH_MS) return row.access_token

  // A lock whose time ran out means a refresh started and never reported
  // back. Wolt may have rotated the pair: do not send the old token again.
  if (row.refresh_lock_until != null && Date.parse(row.refresh_lock_until) <= now()) {
    const message = 'A previous Wolt token refresh did not finish. Reconnect Wolt.'
    await store.markBroken(row.venue_id, message)
    throw new WoltNotConnectedError(`Wolt connection is broken: ${message}`)
  }

  const claimed =
    row.refresh_lock_until == null &&
    (await store.claimRefreshLock(row.venue_id, row.refresh_obtained_at, iso(now() + LOCK_MS)))
  if (claimed) {
    let json
    try {
      json = await tokenRequest({ grant_type: 'refresh_token', refresh_token: row.refresh_token }, { fetchImpl })
    } catch (e) {
      if (e.permanent || e.ambiguous) await store.markBroken(row.venue_id, e.message)
      else await store.releaseLock(row.venue_id)
      throw e
    }
    const tokens = toTokenRow(json, now())
    await saveWithRetry(store, row.venue_id, tokens, sleep)
    return tokens.access_token
  }

  // Someone else is refreshing (or just did). Wait for the new pair.
  for (let waited = 0; waited < POLL_LIMIT_MS; waited += POLL_MS) {
    await sleep(POLL_MS)
    const r = await store.readConnection()
    if (!r) throw new WoltNotConnectedError()
    if (r.status === 'broken') throw new WoltNotConnectedError(`Wolt connection is broken: ${r.last_error || 'reconnect it'}`)
    if (r.refresh_obtained_at !== row.refresh_obtained_at) return r.access_token
  }
  throw new Error('Timed out waiting for another request to refresh the Wolt token')
}

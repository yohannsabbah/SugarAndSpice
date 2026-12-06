import { getAccessToken, exchangeCode, WoltNotConnectedError } from '../../src/lib/wolt-api/tokens.js'

let failed = 0
function check(label, actual, expected) {
  if (actual !== expected) {
    failed++
    console.error(`FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}
async function rejects(label, p, cls) {
  try { await p; failed++; console.error(`FAIL ${label}: expected rejection`) }
  catch (e) { if (cls && !(e instanceof cls)) { failed++; console.error(`FAIL ${label}: wrong error ${e.name}: ${e.message}`) } }
}

process.env.WOLT_ENV = 'development'
process.env.WOLT_CLIENT_ID = 'cid'
process.env.WOLT_CLIENT_SECRET = 'csecret'
process.env.WOLT_REDIRECT_URL = 'https://example.test/api/wolt/oauth/callback'

const T0 = Date.parse('2026-11-26T10:00:00Z')
const iso = (ms) => new Date(ms).toISOString()
const tick = () => new Promise((r) => setTimeout(r, 1))
const fastSleep = () => new Promise((r) => setTimeout(r, 2))
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const fakeJwt = (venue, n) => `${b64({ alg: 'RS256' })}.${b64({ integration: { id: 'int-1', venue_id: venue }, n })}.sig`

function makeStore(row) {
  const calls = { markBroken: 0, saveTokens: 0, saveFailures: 0 }
  const store = {
    row: row && { status: 'active', refresh_lock_until: null, ...row },
    calls,
    async readConnection() { await tick(); return this.row && { ...this.row } },
    claimArgs: [],
    async claimRefreshLock(...args) {
      const [venueId, refreshObtainedAt, untilIso] = args
      this.claimArgs.push(args)
      await tick()
      const r = this.row
      if (!r || r.venue_id !== venueId || r.refresh_obtained_at !== refreshObtainedAt) return false
      if (r.refresh_lock_until != null) return false
      r.refresh_lock_until = untilIso
      return true
    },
    async saveTokens(venueId, t) {
      await tick(); calls.saveTokens++
      if (calls.saveFailures > 0) { calls.saveFailures--; throw new Error('db down') }
      Object.assign(this.row, t, { refresh_lock_until: null, status: 'active', last_error: null })
    },
    async releaseLock() { await tick(); this.row.refresh_lock_until = null },
    async markBroken(venueId, message) { await tick(); calls.markBroken++; Object.assign(this.row, { status: 'broken', last_error: message, refresh_lock_until: null }) },
  }
  return store
}

function makeFetch(responder) {
  const f = async (url, init) => {
    f.calls.push({ url, init })
    await new Promise((r) => setTimeout(r, 20)) // slow enough for callers to overlap
    return responder(f.calls.length, url, init)
  }
  f.calls = []
  return f
}
const okTokens = (n) => new Response(JSON.stringify({
  access_token: fakeJwt('venue-1', n), expires_in: 3600, refresh_token: `rt-${n}`, scope: 'offline', token_type: 'bearer',
}), { status: 200, headers: { 'content-type': 'application/json' } })

const baseRow = (over = {}) => ({
  venue_id: 'venue-1', environment: 'development', access_token: 'at-old',
  access_expires_at: iso(T0 + 30 * 60_000), refresh_token: 'rt-old', refresh_obtained_at: iso(T0 - 86_400_000), ...over,
})
const deps = (store, fetchImpl, extra = {}) => ({ store, fetchImpl, now: () => T0, sleep: fastSleep, ...extra })

// 1. valid token is reused, no Wolt call
{
  const s = makeStore(baseRow()); const f = makeFetch(okTokens)
  check('valid: returns stored token', await getAccessToken(deps(s, f)), 'at-old')
  check('valid: no fetch', f.calls.length, 0)
}
// 2. token inside the 60 s margin is refreshed
{
  const s = makeStore(baseRow({ access_expires_at: iso(T0 + 30_000) })); const f = makeFetch(okTokens)
  const tok = await getAccessToken(deps(s, f))
  check('near expiry: one fetch', f.calls.length, 1)
  check('near expiry: returns new token', tok, fakeJwt('venue-1', 1))
  check('near expiry: new refresh token stored', s.row.refresh_token, 'rt-1')
  check('near expiry: expiry = now + 3600 s', s.row.access_expires_at, iso(T0 + 3600_000))
  check('near expiry: refresh_obtained_at = now', s.row.refresh_obtained_at, iso(T0))
  check('near expiry: lock cleared', s.row.refresh_lock_until, null)
  const { url, init } = f.calls[0]
  check('refresh: dev token url', url, 'https://integrations-authentication-service.development.dev.woltapi.com/oauth2/token')
  check('refresh: basic auth', init.headers.Authorization, `Basic ${Buffer.from('cid:csecret').toString('base64')}`)
  check('refresh: form content type', init.headers['Content-Type'], 'application/x-www-form-urlencoded')
  const form = new URLSearchParams(init.body)
  check('refresh: grant type', form.get('grant_type'), 'refresh_token')
  check('refresh: sends old refresh token', form.get('refresh_token'), 'rt-old')
}
// 3. two concurrent callers -> exactly one Wolt refresh, both get the new token
{
  const s = makeStore(baseRow({ access_expires_at: iso(T0 - 1000) })); const f = makeFetch(okTokens)
  const [a, b] = await Promise.all([getAccessToken(deps(s, f)), getAccessToken(deps(s, f))])
  check('concurrent: exactly one fetch', f.calls.length, 1)
  check('concurrent: caller A gets new token', a, fakeJwt('venue-1', 1))
  check('concurrent: caller B gets new token', b, fakeJwt('venue-1', 1))
}
// 4. Wolt rejects the refresh token -> broken, lock released, later calls refuse
{
  const s = makeStore(baseRow({ access_expires_at: iso(T0 - 1000) }))
  const f = makeFetch(() => new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'token reused' }), { status: 400 }))
  await rejects('rejected refresh throws', getAccessToken(deps(s, f)))
  check('rejected: markBroken called', s.calls.markBroken, 1)
  check('rejected: status broken', s.row.status, 'broken')
  check('rejected: lock released', s.row.refresh_lock_until, null)
  check('rejected: error names Wolt error', /invalid_grant/.test(s.row.last_error), true)
  check('rejected: error never contains the token', s.row.last_error.includes('rt-old'), false)
  await rejects('broken row refuses', getAccessToken(deps(s, f)), WoltNotConnectedError)
  check('broken: no second fetch', f.calls.length, 1)
}
// 5. Wolt 503 -> lock released, still active, next call retries
{
  const s = makeStore(baseRow({ access_expires_at: iso(T0 - 1000) }))
  const f = makeFetch((n) => (n === 1 ? new Response('busy', { status: 503 }) : okTokens(n)))
  await rejects('503 throws', getAccessToken(deps(s, f)))
  check('503: still active', s.row.status, 'active')
  check('503: lock released', s.row.refresh_lock_until, null)
  check('503: next call succeeds', await getAccessToken(deps(s, f)), fakeJwt('venue-1', 2))
}
// 6. force refreshes a valid token
{
  const s = makeStore(baseRow()); const f = makeFetch(okTokens)
  await getAccessToken(deps(s, f, { force: true }))
  check('force: one fetch', f.calls.length, 1)
}
// 7. DB write fails twice, third attempt wins -> token kept
{
  const s = makeStore(baseRow({ access_expires_at: iso(T0 - 1000) })); s.calls.saveFailures = 2
  const f = makeFetch(okTokens)
  check('save retry: returns new token', await getAccessToken(deps(s, f)), fakeJwt('venue-1', 1))
  check('save retry: three attempts', s.calls.saveTokens, 3)
  check('save retry: stored', s.row.refresh_token, 'rt-1')
}
// 8. no connection row
await rejects('no row refuses', getAccessToken(deps(makeStore(null), makeFetch(okTokens))), WoltNotConnectedError)

// 9. code exchange
{
  const f = makeFetch(okTokens)
  const row = await exchangeCode('ory_ac_1', { fetchImpl: f, now: () => T0 })
  const form = new URLSearchParams(f.calls[0].init.body)
  check('exchange: grant type', form.get('grant_type'), 'authorization_code')
  check('exchange: code', form.get('code'), 'ory_ac_1')
  check('exchange: redirect_uri', form.get('redirect_uri'), 'https://example.test/api/wolt/oauth/callback')
  check('exchange: venue from token', row.venue_id, 'venue-1')
  check('exchange: integration id', row.integration_id, 'int-1')
  check('exchange: environment', row.environment, 'development')
  check('exchange: refresh token', row.refresh_token, 'rt-1')
  check('exchange: status active', row.status, 'active')
  const bad = makeFetch(() => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }))
  await rejects('exchange: rejected code throws', exchangeCode('used', { fetchImpl: bad, now: () => T0 }))
}

// 10. every save fails -> row marked broken, so the rotated refresh token is never re-sent
{
  const s = makeStore(baseRow({ access_expires_at: iso(T0 - 1000) })); s.calls.saveFailures = 3
  const f = makeFetch(okTokens)
  await rejects('save fails: throws', getAccessToken(deps(s, f)))
  check('save fails: marked broken', s.row.status, 'broken')
  check('save fails: markBroken called', s.calls.markBroken, 1)
  await rejects('save fails: next call refuses', getAccessToken(deps(s, f)), WoltNotConnectedError)
  check('save fails: no second Wolt call', f.calls.length, 1)
}
// 11. a lock left behind by a refresh that never finished -> broken, never re-sent
{
  const s = makeStore(baseRow({ access_expires_at: iso(T0 - 1000), refresh_lock_until: iso(T0 - 5000) }))
  const f = makeFetch(okTokens)
  await rejects('stale lock: throws', getAccessToken(deps(s, f)))
  check('stale lock: no Wolt call', f.calls.length, 0)
  check('stale lock: marked broken', s.row.status, 'broken')
}
// 12. token request times out -> outcome unknown -> broken, not released for a retry
{
  const s = makeStore(baseRow({ access_expires_at: iso(T0 - 1000) }))
  const f = makeFetch(() => { throw new DOMException('The operation timed out.', 'TimeoutError') })
  await rejects('timeout: throws', getAccessToken(deps(s, f)))
  check('timeout: marked broken', s.row.status, 'broken')
  check('timeout: lock cleared', s.row.refresh_lock_until, null)
}
// 13. the refresh token never goes into the lock query (it would land in request logs)
{
  const s = makeStore(baseRow({ access_expires_at: iso(T0 - 1000) })); const f = makeFetch(okTokens)
  await getAccessToken(deps(s, f))
  check('lock query: called', s.claimArgs.length, 1)
  check('lock query: no refresh token in args', JSON.stringify(s.claimArgs).includes('rt-old'), false)
}

if (failed) { console.error(`wolt-api-tokens: ${failed} check(s) failed`); process.exit(1) }
console.log('wolt-api-tokens: all checks passed')

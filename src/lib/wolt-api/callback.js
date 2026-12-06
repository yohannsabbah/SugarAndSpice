import 'server-only'
import { timingSafeEqual } from 'node:crypto'

// Cookie that carries the OAuth `state` from /api/wolt/oauth/start to the
// callback. Scoped to the OAuth routes, httpOnly, 15 minutes.
export const STATE_COOKIE = 'wolt_oauth_state'
export const STATE_COOKIE_PATH = '/api/wolt/oauth'
export const STATE_COOKIE_MAX_AGE = 15 * 60

const fail = (reason) => ({ redirect: `/admin/wolt?wolt_error=${reason}` })

function sameState(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || a.length !== b.length) return false
  return timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

// Decides what happens when Wolt sends the owner back. The route reads the
// request and applies the redirect; this function holds the rules so the
// check script can test them without a server.
export async function handleCallback({ code, state, cookieState, error }, { exchange, store }) {
  // CSRF guard first: never act on a callback we did not start.
  if (!sameState(state, cookieState)) return fail('state')
  if (error) return fail('denied')
  if (!code) return fail('code')

  let row
  try {
    row = await exchange(code)
  } catch (e) {
    console.error('Wolt code exchange failed:', e.message)
    return fail('exchange')
  }
  await store.upsertConnection(row)
  return { redirect: '/admin/wolt?wolt=connected' }
}

// Absolute URL on the app's public origin. Behind Amplify the request URL
// can carry an internal host, so prefer the registered redirect URL's origin.
export function appUrl(path, req) {
  const origin = process.env.WOLT_REDIRECT_URL ? new URL(process.env.WOLT_REDIRECT_URL).origin : new URL(req.url).origin
  return new URL(path, origin)
}

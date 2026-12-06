import { handleCallback } from '../../src/lib/wolt-api/callback.js'

let failed = 0
function check(label, actual, expected) {
  if (actual !== expected) {
    failed++
    console.error(`FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

function setup({ exchangeThrows = false } = {}) {
  const seen = { exchanged: [], upserted: [] }
  const exchange = async (code) => {
    seen.exchanged.push(code)
    if (exchangeThrows) throw new Error('invalid_grant')
    return { venue_id: 'venue-1', access_token: 'at', refresh_token: 'rt' }
  }
  const store = { upsertConnection: async (row) => { seen.upserted.push(row) } }
  return { seen, deps: { exchange, store } }
}
const S = 'abcdef0123456789abcdef0123456789'

{
  const { seen, deps } = setup()
  const r = await handleCallback({ code: 'c', state: null, cookieState: S }, deps)
  check('missing state -> state error', r.redirect, '/admin/wolt?wolt_error=state')
  check('missing state -> no exchange', seen.exchanged.length, 0)
}
{
  const { seen, deps } = setup()
  const r = await handleCallback({ code: 'c', state: S, cookieState: null }, deps)
  check('missing cookie -> state error', r.redirect, '/admin/wolt?wolt_error=state')
  check('missing cookie -> no exchange', seen.exchanged.length, 0)
}
{
  const { seen, deps } = setup()
  const r = await handleCallback({ code: 'c', state: S, cookieState: S.replace('a', 'b') }, deps)
  check('mismatched state -> state error', r.redirect, '/admin/wolt?wolt_error=state')
  check('mismatched state -> no exchange', seen.exchanged.length, 0)
}
{
  const { seen, deps } = setup()
  const r = await handleCallback({ code: null, state: S, cookieState: S, error: 'access_denied' }, deps)
  check('owner declined -> denied error', r.redirect, '/admin/wolt?wolt_error=denied')
  check('owner declined -> no exchange', seen.exchanged.length, 0)
}
{
  const { seen, deps } = setup()
  const r = await handleCallback({ code: '', state: S, cookieState: S }, deps)
  check('missing code -> code error', r.redirect, '/admin/wolt?wolt_error=code')
  check('missing code -> no exchange', seen.exchanged.length, 0)
}
{
  const { seen, deps } = setup({ exchangeThrows: true })
  const r = await handleCallback({ code: 'c', state: S, cookieState: S }, deps)
  check('exchange fails -> exchange error', r.redirect, '/admin/wolt?wolt_error=exchange')
  check('exchange fails -> nothing stored', seen.upserted.length, 0)
}
{
  const { seen, deps } = setup()
  const r = await handleCallback({ code: 'ory_ac_1', state: S, cookieState: S }, deps)
  check('success -> connected', r.redirect, '/admin/wolt?wolt=connected')
  check('success -> exchanged the code', seen.exchanged[0], 'ory_ac_1')
  check('success -> stored venue', seen.upserted[0]?.venue_id, 'venue-1')
}

if (failed) { console.error(`wolt-api-callback: ${failed} check(s) failed`); process.exit(1) }
console.log('wolt-api-callback: all checks passed')

import { createHmac } from 'node:crypto'
import { woltUrls, buildIntegrateUrl, woltConfigWarnings } from '../../src/lib/wolt-api/config.js'
import { verifyWoltSignature, eventKey } from '../../src/lib/wolt-api/signature.js'
import { decodeJwtPayload, venueIdFromAccessToken } from '../../src/lib/wolt-api/jwt.js'

let failed = 0
function check(label, actual, expected) {
  if (actual !== expected) {
    failed++
    console.error(`FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}
function throws(label, fn) {
  try { fn(); failed++; console.error(`FAIL ${label}: expected a throw`) } catch {}
}

// -- signature ----------------------------------------------------------
const secret = 'test-secret-0123456789abcdef'
const body = '{"id":"n1","type":"order.notification"}'
const sig = createHmac('sha256', secret).update(body).digest('hex')
check('good signature', verifyWoltSignature(body, sig, secret), true)
check('good signature, upper-case hex', verifyWoltSignature(body, sig.toUpperCase(), secret), true)
check('wrong secret', verifyWoltSignature(body, sig, 'other-secret'), false)
check('tampered body', verifyWoltSignature(body + ' ', sig, secret), false)
check('missing header', verifyWoltSignature(body, null, secret), false)
check('short header', verifyWoltSignature(body, sig.slice(0, 10), secret), false)
check('non-hex header', verifyWoltSignature(body, 'z'.repeat(64), secret), false)
check('empty secret never verifies', verifyWoltSignature(body, createHmac('sha256', '').update(body).digest('hex'), ''), false)

// -- eventKey -----------------------------------------------------------
check('event key uses id', eventKey({ id: 'n1' }, '{}'), 'n1')
check('event key hashes body without id', eventKey({ event_type: 'X' }, '{}').startsWith('sha256:'), true)
check('event key hash is stable', eventKey({}, 'abc'), eventKey({}, 'abc'))

// -- jwt ----------------------------------------------------------------
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = `${b64({ alg: 'RS256' })}.${b64({ integration: { id: 'i1', venue_id: 'v1' }, exp: 1 })}.sig`
check('venue from token', venueIdFromAccessToken(jwt), 'v1')
check('payload decode', decodeJwtPayload(jwt).integration.id, 'i1')
check('garbage token -> null venue', venueIdFromAccessToken('not-a-jwt'), null)
check('token without claim -> null venue', venueIdFromAccessToken(`${b64({})}.${b64({ sub: 'x' })}.s`), null)

// -- config -------------------------------------------------------------
check('dev token url', woltUrls('development').token, 'https://integrations-authentication-service.development.dev.woltapi.com/oauth2/token')
check('prod token url', woltUrls('production').token, 'https://integrations-authentication-service.wolt.com/oauth2/token')
check('dev integrate url', woltUrls('development').integrate, 'https://developer.development.dev.woltapi.com/integrate')
check('prod integrate url', woltUrls('production').integrate, 'https://developer.wolt.com/integrate')
check('dev orders base', woltUrls('development').orders, 'https://pos-integration-service.development.dev.woltapi.com')
check('prod orders base', woltUrls('production').orders, 'https://pos-integration-service.wolt.com')
throws('unknown env throws', () => woltUrls('staging'))

process.env.WOLT_ENV = 'development'
process.env.WOLT_CLIENT_ID = 'cid-1'
process.env.WOLT_REDIRECT_URL = 'https://example.test/api/wolt/oauth/callback'
const u = new URL(buildIntegrateUrl({ state: 'abcdef0123456789', venueName: 'Sugar & Spice' }))
check('integrate host', `${u.origin}${u.pathname}`, 'https://developer.development.dev.woltapi.com/integrate')
check('integrate client_id', u.searchParams.get('client_id'), 'cid-1')
check('integrate redirect_url', u.searchParams.get('redirect_url'), 'https://example.test/api/wolt/oauth/callback')
check('integrate state', u.searchParams.get('state'), 'abcdef0123456789')
check('integrate venue_name', u.searchParams.get('venue_name'), 'Sugar & Spice')

// -- config warnings shown on the admin card --------------------------------
delete process.env.WOLT_WEBHOOK_SECRET; delete process.env.WOLT_CRON_SECRET
check('warns: webhook secret missing', woltConfigWarnings().some((w) => w.includes('WOLT_WEBHOOK_SECRET')), true)
check('warns: cron secret missing', woltConfigWarnings().some((w) => w.includes('WOLT_CRON_SECRET')), true)
process.env.WOLT_WEBHOOK_SECRET = 'a'.repeat(64); process.env.WOLT_CRON_SECRET = 'b'.repeat(64)
check('no warnings when both set', woltConfigWarnings().length, 0)
process.env.WOLT_WEBHOOK_SECRET = 'short'
check('warns: webhook secret too short', woltConfigWarnings().some((w) => w.includes('WOLT_WEBHOOK_SECRET')), true)

if (failed) { console.error(`wolt-api-helpers: ${failed} check(s) failed`); process.exit(1) }
console.log('wolt-api-helpers: all checks passed')

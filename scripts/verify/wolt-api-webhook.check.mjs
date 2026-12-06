import { createHmac } from 'node:crypto'
import { handleWebhook } from '../../src/lib/wolt-api/webhook.js'
import { runKeepAlive } from '../../src/lib/wolt-api/keepalive.js'

let failed = 0
function check(label, actual, expected) {
  if (actual !== expected) {
    failed++
    console.error(`FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

const SECRET = 'webhook-secret-0123456789abcdef'
const sign = (body, secret = SECRET) => createHmac('sha256', secret).update(body).digest('hex')

function makeDeps({ fetchThrows = false, fetchStatus = 502, insertThrows = false } = {}) {
  const events = new Map(); const orders = new Map(); const fetched = []
  const store = {
    async insertWebhookEvent(row) {
      if (insertThrows) throw new Error('db down')
      if (events.has(row.event_key)) return 'duplicate'
      events.set(row.event_key, { ...row, processed_at: null, error: null }); return 'inserted'
    },
    async markEventProcessed(key, err, final = false) {
      const e = events.get(key)
      if (err) { e.error = err; if (final) e.processed_at = 'now' } else { e.processed_at = 'now'; e.error = null }
    },
    async upsertApiOrder(row) { orders.set(row.order_id, row) },
  }
  const fetchOrder = async (id) => {
    fetched.push(id)
    if (fetchThrows) throw Object.assign(new Error(`Wolt order fetch failed: HTTP ${fetchStatus}`), { status: fetchStatus })
    return { id, venue: { id: 'venue-1' }, order_number: '42', order_status: 'production', created_at: '2026-11-26T10:00:00Z', items: [] }
  }
  return { events, orders, fetched, deps: { secret: SECRET, store, fetchOrder, environment: 'development' } }
}

const orderBody = JSON.stringify({
  id: 'notif-1', type: 'order.notification',
  order: { id: 'order-1', venue_id: 'venue-1', status: 'PRODUCTION', resource_url: 'https://evil.example/orders/order-1' },
  created_at: '2026-11-26T10:00:00Z',
})

// signature and config
{
  const t = makeDeps()
  const r = await handleWebhook(orderBody, sign(orderBody), { ...t.deps, secret: '' })
  check('no secret -> 503', r.status, 503); check('no secret -> nothing stored', t.events.size, 0)
}
{
  const t = makeDeps()
  const r = await handleWebhook(orderBody, sign(orderBody, 'wrong'), t.deps)
  check('bad signature -> 401', r.status, 401); check('bad signature -> nothing stored', t.events.size, 0)
}
{
  const t = makeDeps()
  const r = await handleWebhook(orderBody, null, t.deps)
  check('no signature -> 401', r.status, 401); check('no signature -> nothing stored', t.events.size, 0)
}
{
  const t = makeDeps(); const bad = 'not json'
  const r = await handleWebhook(bad, sign(bad), t.deps)
  check('bad json -> 400', r.status, 400); check('bad json -> nothing stored', t.events.size, 0)
}
// happy path
{
  const t = makeDeps()
  const r = await handleWebhook(orderBody, sign(orderBody), t.deps)
  check('order -> 200', r.status, 200)
  const e = t.events.get('notif-1')
  check('order -> event stored', Boolean(e), true)
  check('order -> event type', e.type, 'order.notification')
  check('order -> event order id', e.order_id, 'order-1')
  check('order -> event status', e.order_status, 'PRODUCTION')
  check('order -> fetched by id only', t.fetched[0], 'order-1')
  const o = t.orders.get('order-1')
  check('order -> order stored', o?.order_number, '42')
  check('order -> order status', o?.status, 'production')
  check('order -> placed_at', o?.placed_at, '2026-11-26T10:00:00Z')
  check('order -> venue', o?.venue_id, 'venue-1')
  check('order -> environment', o?.environment, 'development')
  check('order -> event processed', e.processed_at, 'now')
  // Wolt re-sends the same notification
  const again = await handleWebhook(orderBody, sign(orderBody), t.deps)
  check('duplicate -> 200', again.status, 200)
  check('duplicate -> no second fetch', t.fetched.length, 1)
  check('duplicate -> one event', t.events.size, 1)
}
// order fetch fails: still 200, error kept for retry
{
  const t = makeDeps({ fetchThrows: true })
  const r = await handleWebhook(orderBody, sign(orderBody), t.deps)
  check('fetch fails -> 200', r.status, 200)
  check('fetch fails -> not processed', t.events.get('notif-1').processed_at, null)
  check('fetch fails -> error kept', /502/.test(t.events.get('notif-1').error), true)
  check('fetch fails -> no order row', t.orders.size, 0)
}
// event store down: 500 so Wolt retries
{
  const t = makeDeps({ insertThrows: true })
  const r = await handleWebhook(orderBody, sign(orderBody), t.deps)
  check('store down -> 500', r.status, 500)
}
// unsafe order id: never fetched
{
  const t = makeDeps(); const body = JSON.stringify({ id: 'n9', type: 'order.notification', order: { id: '../admin', venue_id: 'v' } })
  const r = await handleWebhook(body, sign(body), t.deps)
  check('unsafe id -> 200', r.status, 200)
  check('unsafe id -> no fetch', t.fetched.length, 0)
  check('unsafe id -> error kept', t.events.get('n9').error, 'Invalid order id')
  check('unsafe id -> closed, not retried forever', t.events.get('n9').processed_at, 'now')
}
// order Wolt does not know (404): closed with the error, so it cannot clog the retry queue
{
  const t = makeDeps({ fetchThrows: true, fetchStatus: 404 })
  await handleWebhook(orderBody, sign(orderBody), t.deps)
  check('404 -> closed', t.events.get('notif-1').processed_at, 'now')
  check('404 -> error kept', /404/.test(t.events.get('notif-1').error), true)
}
// venue event has no id: stored under a body hash, no fetch, processed
{
  const t = makeDeps(); const body = JSON.stringify({ event_type: 'VENUE_OFFLINE_ALERT_TRIGGERED', venue_id: 'venue-1', details: {} })
  const r = await handleWebhook(body, sign(body), t.deps)
  check('venue event -> 200', r.status, 200)
  const [key, e] = [...t.events.entries()][0]
  check('venue event -> hash key', key.startsWith('sha256:'), true)
  check('venue event -> type from event_type', e.type, 'VENUE_OFFLINE_ALERT_TRIGGERED')
  check('venue event -> venue id', e.venue_id, 'venue-1')
  check('venue event -> no fetch', t.fetched.length, 0)
  check('venue event -> processed', e.processed_at, 'now')
}

// keep-alive
{
  const NOW = Date.parse('2026-11-26T10:00:00Z'); const day = 86_400_000
  const mk = (ageDays, pending = []) => {
    const log = { refreshed: 0, processed: [] }
    return {
      log,
      deps: {
        now: () => NOW,
        readConnection: async () => (ageDays == null ? null : { venue_id: 'v', status: 'active', refresh_obtained_at: new Date(NOW - ageDays * day).toISOString() }),
        refresh: async () => { log.refreshed++ },
        listUnprocessedOrderEvents: async () => pending,
        processEvent: async (ev) => { log.processed.push(ev.event_key) },
      },
    }
  }
  let k = mk(8); let s = await runKeepAlive(k.deps)
  check('keepalive: 8-day-old token refreshed', k.log.refreshed, 1); check('keepalive: summary refreshed', s.refreshed, true)
  k = mk(2); s = await runKeepAlive(k.deps)
  check('keepalive: 2-day-old token left alone', k.log.refreshed, 0)
  k = mk(null); s = await runKeepAlive(k.deps)
  check('keepalive: not connected', s.connected, false); check('keepalive: no refresh when not connected', k.log.refreshed, 0)
  k = mk(1, [{ event_key: 'a', order_id: 'o1', payload: {} }, { event_key: 'b', order_id: 'o2', payload: {} }]); s = await runKeepAlive(k.deps)
  check('keepalive: retries pending events', k.log.processed.join(','), 'a,b'); check('keepalive: retried count', s.retried, 2)
}

if (failed) { console.error(`wolt-api-webhook: ${failed} check(s) failed`); process.exit(1) }
console.log('wolt-api-webhook: all checks passed')

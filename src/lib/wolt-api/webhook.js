import 'server-only'
import { verifyWoltSignature, eventKey } from './signature.js'

// Wolt order ids are hex; allow a little more, but never anything that
// could change the URL path we build.
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/

function orderRow(full, notification, environment) {
  return {
    order_id: full?.id ?? notification.order.id,
    venue_id: full?.venue?.id ?? notification.order.venue_id,
    environment,
    order_number: full?.order_number ?? null,
    status: full?.order_status ?? null,
    placed_at: full?.created_at ?? null,
    payload: full,
  }
}

// Fetch the full order for one stored order notification and save it.
// Never throws: a failure is written on the event so keep-alive can retry.
// Failures that can never succeed (bad id, order unknown to Wolt) close the
// event with the error, so they cannot fill the retry queue.
export async function processOrderEvent({ event_key, payload }, { store, fetchOrder, environment }) {
  const id = payload?.order?.id
  if (!SAFE_ID.test(id ?? '')) {
    await store.markEventProcessed(event_key, 'Invalid order id', true)
    return false
  }
  try {
    // Fetch by id from our configured Wolt host only. The notification's
    // resource_url is ignored so our bearer token never goes elsewhere.
    const full = await fetchOrder(id)
    await store.upsertApiOrder(orderRow(full, payload, environment))
    await store.markEventProcessed(event_key, null)
    return true
  } catch (e) {
    await store.markEventProcessed(event_key, String(e.message || e).slice(0, 500), e?.status === 404)
    return false
  }
}

// The whole webhook decision, without HTTP. Returns { status, body }.
// 200 means "stored, do not retry". Anything else makes Wolt retry (3 times,
// 5 s apart), which is what we want when our own storage is down.
export async function handleWebhook(rawBody, signatureHeader, { secret, store, fetchOrder, environment }) {
  if (!secret) return { status: 503, body: { error: 'Webhook secret not configured' } }
  if (!verifyWoltSignature(rawBody, signatureHeader, secret)) return { status: 401, body: { error: 'Bad signature' } }

  let n
  try {
    n = JSON.parse(rawBody)
  } catch {
    return { status: 400, body: { error: 'Body is not JSON' } }
  }
  if (!n || typeof n !== 'object') return { status: 400, body: { error: 'Body is not an object' } }

  const key = eventKey(n, rawBody)
  const type = n.type ?? n.event_type ?? null
  let inserted
  try {
    inserted = await store.insertWebhookEvent({
      event_key: key,
      type,
      order_id: typeof n.order?.id === 'string' ? n.order.id : null,
      venue_id: n.order?.venue_id ?? n.venue_id ?? null,
      order_status: n.order?.status ?? null,
      payload: n,
    })
  } catch (e) {
    console.error('Wolt webhook: could not store event:', e.message)
    return { status: 500, body: { error: 'Could not store event' } }
  }
  if (inserted === 'duplicate') return { status: 200, body: { ok: true, duplicate: true } }

  if (type === 'order.notification') {
    await processOrderEvent({ event_key: key, payload: n }, { store, fetchOrder, environment })
  } else {
    // Courier, review and venue events: kept as-is for now, nothing to fetch.
    await store.markEventProcessed(key, null)
  }
  return { status: 200, body: { ok: true } }
}

import 'server-only'
import { createClient } from '@supabase/supabase-js'

// Storage for the Wolt partner API: tokens, webhook notifications and live
// orders. These tables hold OAuth tokens and customer data, so they have RLS
// on with no policies: the app's publishable SUPABASE_KEY cannot read them.
// Only this module touches them, with the server-only SUPABASE_SECRET_KEY.

let client = null
function db() {
  if (client) return client
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) throw new Error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY in environment')
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return client
}

const nowIso = () => new Date().toISOString()

function must({ error }, what) {
  if (error) throw new Error(`${what}: ${error.message}`)
}

// ─── wolt_connection ────────────────────────────────────────────────────────
// One row: the shop has one Wolt venue.

export async function readConnection() {
  const res = await db().from('wolt_connection').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle()
  must(res, 'Read Wolt connection')
  return res.data
}

// Compare-and-set: take the refresh lock only if the row is still the
// generation we read (refresh_obtained_at) and nobody holds the lock. The
// refresh token itself is never put in the filter: PostgREST filters travel
// in the URL, and URLs end up in request logs.
export async function claimRefreshLock(venueId, refreshObtainedAt, untilIso) {
  const res = await db()
    .from('wolt_connection')
    .update({ refresh_lock_until: untilIso })
    .eq('venue_id', venueId)
    .eq('refresh_obtained_at', refreshObtainedAt)
    .is('refresh_lock_until', null)
    .select('venue_id')
  must(res, 'Claim Wolt refresh lock')
  return res.data.length === 1
}

export async function saveTokens(venueId, tokens) {
  const res = await db()
    .from('wolt_connection')
    .update({ ...tokens, refresh_lock_until: null, status: 'active', last_error: null, updated_at: nowIso() })
    .eq('venue_id', venueId)
    .select('venue_id')
  must(res, 'Save Wolt tokens')
  if (res.data.length !== 1) throw new Error('Save Wolt tokens: connection row not found')
}

export async function releaseLock(venueId) {
  must(await db().from('wolt_connection').update({ refresh_lock_until: null }).eq('venue_id', venueId), 'Release Wolt lock')
}

export async function markBroken(venueId, message) {
  must(
    await db()
      .from('wolt_connection')
      .update({ status: 'broken', last_error: message, refresh_lock_until: null, updated_at: nowIso() })
      .eq('venue_id', venueId),
    'Mark Wolt connection broken'
  )
}

// After a (re)connect. If the owner picked a different venue, the old row
// goes: the shop has one venue and the old tokens no longer matter.
export async function upsertConnection(row) {
  must(await db().from('wolt_connection').delete().neq('venue_id', row.venue_id), 'Remove old Wolt venue')
  must(
    await db().from('wolt_connection').upsert({ ...row, connected_at: nowIso(), updated_at: nowIso() }, { onConflict: 'venue_id' }),
    'Save Wolt connection'
  )
}

export const woltStore = { readConnection, claimRefreshLock, saveTokens, releaseLock, markBroken }

// ─── wolt_webhook_events ────────────────────────────────────────────────────

// 'inserted', or 'duplicate' when Wolt re-sends a notification we have.
export async function insertWebhookEvent(row) {
  const { error } = await db().from('wolt_webhook_events').insert(row)
  if (!error) return 'inserted'
  if (error.code === '23505') return 'duplicate'
  throw new Error(`Save Wolt webhook event: ${error.message}`)
}

// errorMessage null: done. With an error: kept open for a retry, unless
// final is true (the error can never go away), which closes it.
export async function markEventProcessed(eventKey, errorMessage = null, final = false) {
  const update = !errorMessage
    ? { processed_at: nowIso(), error: null }
    : final
      ? { processed_at: nowIso(), error: errorMessage }
      : { error: errorMessage }
  must(
    await db()
      .from('wolt_webhook_events')
      .update(update)
      .eq('event_key', eventKey),
    'Update Wolt webhook event'
  )
}

export async function listUnprocessedOrderEvents(limit = 20) {
  const res = await db()
    .from('wolt_webhook_events')
    .select('event_key, order_id, payload')
    .eq('type', 'order.notification')
    .is('processed_at', null)
    .order('received_at', { ascending: true })
    .limit(limit)
  must(res, 'List unprocessed Wolt events')
  return res.data
}

// ─── wolt_api_orders ────────────────────────────────────────────────────────

export async function upsertApiOrder(row) {
  must(await db().from('wolt_api_orders').upsert({ ...row, updated_at: nowIso() }, { onConflict: 'order_id' }), 'Save Wolt order')
}

export async function countApiOrders() {
  const res = await db().from('wolt_api_orders').select('order_id', { count: 'exact', head: true })
  must(res, 'Count Wolt orders')
  return res.count ?? 0
}

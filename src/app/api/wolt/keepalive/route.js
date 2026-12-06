import { timingSafeEqual } from 'node:crypto'
import { runKeepAlive } from '@/lib/wolt-api/keepalive'
import { processOrderEvent } from '@/lib/wolt-api/webhook'
import { getAccessToken } from '@/lib/wolt-api/tokens'
import { fetchOrder } from '@/lib/wolt-api/orders'
import { woltUrls } from '@/lib/wolt-api/config'
import {
  woltStore,
  readConnection,
  listUnprocessedOrderEvents,
  markEventProcessed,
  upsertApiOrder,
} from '@/lib/db/woltApi'

// Called by a scheduler (daily is enough) with header x-cron-secret.
// Keeps the 30-day refresh token alive and retries failed order fetches.
function authorized(req) {
  const secret = process.env.WOLT_CRON_SECRET
  const given = req.headers.get('x-cron-secret')
  if (!secret || !given || given.length !== secret.length) return false
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret))
}

async function handle(req) {
  if (!authorized(req)) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const environment = woltUrls().env
    const summary = await runKeepAlive({
      readConnection,
      refresh: () => getAccessToken({ store: woltStore, force: true }),
      listUnprocessedOrderEvents,
      processEvent: (ev) => processOrderEvent(ev, { store: { markEventProcessed, upsertApiOrder }, fetchOrder, environment }),
    })
    return Response.json(summary)
  } catch (e) {
    console.error('Wolt keep-alive failed:', e)
    return Response.json({ error: e.message }, { status: 500 })
  }
}

export const GET = handle
export const POST = handle

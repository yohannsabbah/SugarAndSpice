import { handleWebhook } from '@/lib/wolt-api/webhook'
import { fetchOrder } from '@/lib/wolt-api/orders'
import { woltUrls } from '@/lib/wolt-api/config'
import { insertWebhookEvent, markEventProcessed, upsertApiOrder } from '@/lib/db/woltApi'

// Wolt calls this on every order status change (and courier, review and
// venue events). Registered with Wolt as the order webhook URL.
export async function POST(req) {
  try {
    const raw = await req.text()
    let environment = null
    try { environment = woltUrls().env } catch {}
    const { status, body } = await handleWebhook(raw, req.headers.get('wolt-signature'), {
      secret: process.env.WOLT_WEBHOOK_SECRET,
      store: { insertWebhookEvent, markEventProcessed, upsertApiOrder },
      fetchOrder,
      environment,
    })
    return Response.json(body, { status })
  } catch (e) {
    console.error('Wolt webhook failed:', e)
    return Response.json({ error: 'Server error' }, { status: 500 })
  }
}

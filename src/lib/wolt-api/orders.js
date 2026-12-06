import 'server-only'
import { woltUrls } from './config.js'
import { getAccessToken } from './tokens.js'
import { woltStore } from '@/lib/db/woltApi'

// Full order (v2 payload) for one Wolt order id, from our configured host.
export async function fetchOrder(orderId) {
  const token = await getAccessToken({ store: woltStore })
  const res = await fetch(`${woltUrls().orders}/v2/orders/${encodeURIComponent(orderId)}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) throw Object.assign(new Error(`Wolt order fetch failed: HTTP ${res.status}`), { status: res.status })
  return res.json()
}

import 'server-only'

// Refresh tokens die after 30 days without use. A quiet month (holiday,
// renovation) must not cost us the connection, so a scheduled call
// refreshes once the refresh token is older than this.
export const KEEPALIVE_AFTER_DAYS = 7
const DAY_MS = 86_400_000

export async function runKeepAlive({ now = Date.now, readConnection, refresh, listUnprocessedOrderEvents, processEvent }) {
  const row = await readConnection()
  if (!row) return { connected: false, refreshed: false, retried: 0 }

  let refreshed = false
  const ageDays = (now() - Date.parse(row.refresh_obtained_at)) / DAY_MS
  if (row.status === 'active' && ageDays > KEEPALIVE_AFTER_DAYS) {
    await refresh()
    refreshed = true
  }

  const pending = await listUnprocessedOrderEvents(20)
  for (const ev of pending) await processEvent(ev)

  return { connected: true, status: row.status, refreshed, retried: pending.length, refreshAgeDays: Math.round(ageDays * 10) / 10 }
}

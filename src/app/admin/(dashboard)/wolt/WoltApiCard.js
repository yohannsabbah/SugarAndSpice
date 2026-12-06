import { woltConfigured, woltConfigWarnings } from '@/lib/wolt-api/config'
import { readConnection, countApiOrders } from '@/lib/db/woltApi'

// Status of the live Wolt API connection (OAuth tokens + order webhook),
// with the Connect / Reconnect button. Never shows a token.

const ERRORS = {
  state: 'The answer from Wolt did not match this browser session. Start the connection again.',
  denied: 'The connection was not approved on Wolt.',
  code: 'Wolt did not send a connection code. Start the connection again.',
  exchange: 'Wolt refused the connection code. Codes expire after 1 hour. Start the connection again.',
  config: 'The Wolt API settings are missing on the server.',
}

const fmt = (iso) =>
  iso ? new Date(iso).toLocaleString('en-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'medium', timeStyle: 'short' }) : '—'
const daysSince = (iso) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86_400_000) : null)

export default async function WoltApiCard({ sp }) {
  const configured = woltConfigured()
  let conn = null
  let orders = 0
  let loadError = null
  if (configured) {
    try {
      ;[conn, orders] = await Promise.all([readConnection(), countApiOrders()])
    } catch (e) {
      loadError = e.message
    }
  }

  const banner = sp?.wolt === 'connected'
    ? { ok: true, text: 'Wolt is connected.' }
    : sp?.wolt_error
      ? { ok: false, text: ERRORS[sp.wolt_error] || 'The Wolt connection failed.' }
      : null

  let status
  if (!configured) status = { color: 'var(--muted)', text: 'Not configured — waiting for the Wolt client ID and secret.' }
  else if (loadError) status = { color: 'var(--danger)', text: `Could not read the connection: ${loadError}` }
  else if (!conn) status = { color: 'var(--muted)', text: 'Not connected.' }
  else if (conn.status === 'broken') status = { color: 'var(--danger)', text: `Broken — reconnect. ${conn.last_error || ''}` }
  else status = { color: 'var(--success)', text: 'Connected.' }

  const refreshAge = daysSince(conn?.refresh_obtained_at)
  const warnings = configured ? woltConfigWarnings() : []

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <h2 className="section-h2" style={{ margin: 0 }}>Wolt API</h2>
        {configured && (
          <a className="btn btn-primary" href="/api/wolt/oauth/start">
            {conn ? 'Reconnect to Wolt' : 'Connect to Wolt'}
          </a>
        )}
      </div>
      {banner && (
        <p style={{ marginTop: 10, color: banner.ok ? 'var(--success)' : 'var(--danger)' }}>{banner.text}</p>
      )}
      <p style={{ marginTop: 10, color: status.color }}>{status.text}</p>
      {warnings.map((w) => (
        <p key={w} style={{ marginTop: 6, color: 'var(--danger)', fontSize: '0.85rem' }}>⚠ {w}</p>
      ))}
      {conn && (
        <dl className="muted" style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 12px', fontSize: '0.85rem', marginTop: 8 }}>
          <dt>Venue</dt><dd>{conn.venue_id}</dd>
          <dt>Environment</dt><dd>{conn.environment}</dd>
          <dt>Connected</dt><dd>{fmt(conn.connected_at)}</dd>
          <dt>Access token until</dt><dd>{fmt(conn.access_expires_at)}</dd>
          <dt>Refresh token age</dt>
          <dd style={{ color: refreshAge > 20 ? 'var(--danger)' : undefined }}>
            {refreshAge} day{refreshAge === 1 ? '' : 's'} (expires after 30)
          </dd>
          <dt>Live orders received</dt><dd>{orders}</dd>
        </dl>
      )}
    </div>
  )
}

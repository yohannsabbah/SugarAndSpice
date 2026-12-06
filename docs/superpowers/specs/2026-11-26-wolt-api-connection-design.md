# Wolt API connection — design

Date: 2026-11-26
Status: approved by owner (2026-11-26)

## Intent

Connect the SugarAndSpice app to the official Wolt partner API. Wolt
(Kayla Tannenbaum, Integration Specialist) opens a development environment
and sends a client ID and secret only after we give them:

1. a **redirect URL** for self-service integration onboarding (SSIO), and
2. an **order webhook URL** (plus an optional signing secret).

This phase builds those two endpoints, stores the OAuth tokens safely, and
records live order notifications. Later phases use the stored token for menu
availability, prices, stock, and a live-orders view on the dashboard.

## Goals

- Owner clicks "Connect to Wolt" on the admin Wolt page, approves the venue on
  Wolt, and comes back connected.
- The app keeps a valid access token without manual work.
- Every signed Wolt webhook call is stored once, and the full order is fetched.

## Non-goals (this phase)

- No menu, item, option, or inventory calls yet (next phase).
- Live orders do not feed the existing invoice-based `wolt_orders` tables or
  the dashboard charts yet. `wolt_orders.period_id` is NOT NULL and live orders
  arrive before the invoice period exists.
- No scheduler wiring for the keep-alive route (route exists, scheduler later).

## Anti-goals

- Never use one refresh token twice. Wolt then revokes all tokens and the venue
  must be reset by Wolt by hand.
- Never accept an unsigned or wrongly signed webhook.
- Never send our bearer token to a host taken from webhook input.

## Constraints (from Wolt docs, read 2026-11-26)

- Auth code: single use, valid 1 hour. Exchanged with HTTP Basic
  (client_id:client_secret), form fields `grant_type=authorization_code`,
  `code`, `redirect_uri` (must equal the one sent to /integrate).
- Access token: 1 hour. Refresh token: 30 days, single use. Each refresh
  returns a new pair. Reuse of a refresh token revokes everything.
- Venue ID: JWT payload claim `integration.venue_id`.
- Webhook: HMAC-SHA256 of the raw body with our secret, hex, in header
  `WOLT-SIGNATURE`. Wolt needs a 200, retries 3 times 5 s apart.
- Order notification body: `{ id, type, order: { id, venue_id, status,
  resource_url }, created_at }`. Fetch full order at `/v2/orders/{id}`.
- All URLs must be HTTPS with a valid certificate.

| | Development | Production |
|---|---|---|
| Integrate | `https://developer.development.dev.woltapi.com/integrate` | `https://developer.wolt.com/integrate` |
| Token | `https://integrations-authentication-service.development.dev.woltapi.com/oauth2/token` | `https://integrations-authentication-service.wolt.com/oauth2/token` |
| Orders | `https://pos-integration-service.development.dev.woltapi.com` | `https://pos-integration-service.wolt.com` |

## Approaches considered (token storage)

1. **Supabase table (chosen).** The app already stores all data in Supabase.
   One row per venue. A conditional UPDATE acts as the refresh lock.
2. AWS Secrets Manager. Stronger at rest, but the app does not use AWS for
   data, the Amplify SSR runtime needs extra IAM work, and locking is harder.
3. Environment variables. Impossible: the refresh token changes on every use.

## Design

### Security of the new tables

The app's `SUPABASE_KEY` is a **publishable** key. Tokens and order payloads
(customer names, phone numbers) must not be readable with it. The three new
tables enable RLS with no policies. Only a new server-only client that uses
`SUPABASE_SECRET_KEY` reads and writes them.

### Tables

- `wolt_connection` — one row per venue: environment, venue_id,
  integration_id, access_token, access_expires_at, refresh_token,
  refresh_obtained_at, refresh_lock_until, status (`active` | `broken`),
  last_error, connected_at, updated_at.
- `wolt_webhook_events` — every verified notification. Key `event_key` =
  notification `id`, or SHA-256 of the body when there is no id (venue
  events). Columns: type, order_id, venue_id, order_status, payload jsonb,
  received_at, processed_at, error.
- `wolt_api_orders` — latest full order per Wolt order id: venue_id,
  environment, order_number, status, placed_at, payload jsonb, first_seen_at,
  updated_at.

### Token lifecycle (single flight)

`getAccessToken()`:
1. Read the row. If the access token is valid for 60+ more seconds, use it.
2. If a lock is set and its time has run out, a refresh started and never
   reported back. Mark the row `broken` (reconnect) and do not refresh.
3. Claim the lock: `UPDATE … SET refresh_lock_until = now+30s WHERE venue_id
   = ? AND refresh_obtained_at = <the one we read> AND refresh_lock_until IS
   NULL`. The refresh token is never used as a filter: filters travel in the
   request URL, and URLs reach request logs. (Changed after the final review.)
4. Winner calls Wolt, saves the new pair (3 write attempts), clears the lock.
   A refused refresh (400/401), a timeout, or new tokens that cannot be saved
   mark the row `broken`: in each case the old refresh token may be dead, and
   sending it again would make Wolt revoke the venue. Other network errors
   and 5xx release the lock for a later retry.
5. Loser polls the row every 500 ms for up to 10 s and uses the new token.

Order events that can never succeed (invalid id, order unknown to Wolt: 404)
are closed with their error so they cannot fill the keep-alive retry queue.
The admin card warns when the webhook or cron secret is missing.

Dependencies (store, fetch, clock) are injected so a check script can prove
that two concurrent callers produce exactly one Wolt refresh call.

### Routes

- `GET /api/wolt/oauth/start` — admin only. Random `state` (32 hex chars) in
  an httpOnly, SameSite=Lax cookie for 15 min. 302 to Wolt /integrate with
  client_id, redirect_url, state, venue_name.
- `GET /api/wolt/oauth/callback` — admin only. Compare state with the cookie,
  exchange the code, read venue_id from the JWT, upsert `wolt_connection`,
  redirect to `/admin/wolt?wolt=connected` (or `?wolt_error=…`).
- `POST /api/wolt/webhook` — read the raw body, verify the signature
  (timing-safe), insert the event (ignore duplicates). For
  `order.notification`, fetch `/v2/orders/{order.id}` from **our** configured
  base URL and upsert `wolt_api_orders`. Always 200 once the event is stored.
  A failed fetch leaves `processed_at` empty for a later retry.
- `GET /api/wolt/keepalive` — requires header `x-cron-secret`. Refreshes the
  token when the refresh token is older than 7 days, and retries unprocessed
  order events. A scheduler is wired in a later step.

### Admin UI

A "Wolt API" card on the admin Wolt page: not connected / connected (venue,
environment, token age) / broken (error), and a Connect / Reconnect button.

### Configuration

New env vars: `WOLT_ENV` (`development` | `production`), `WOLT_CLIENT_ID`,
`WOLT_CLIENT_SECRET`, `WOLT_REDIRECT_URL`, `WOLT_WEBHOOK_SECRET`,
`WOLT_CRON_SECRET`, `SUPABASE_SECRET_KEY`. `amplify.yml` must copy them into
`.env.production`.

URLs for Wolt:
- Redirect: `https://main.d2z2ewd5e91pfj.amplifyapp.com/api/wolt/oauth/callback`
- Webhook: `https://main.d2z2ewd5e91pfj.amplifyapp.com/api/wolt/webhook`
- Events: CREATED, PRODUCTION, READY, DELIVERED, CANCELED

## Left to the builder

File layout under `src/lib/wolt-api/`, error messages, card styling.

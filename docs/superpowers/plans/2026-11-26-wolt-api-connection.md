# Wolt API Connection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect the app to the Wolt partner API: OAuth connect/callback, safe token storage with single-flight refresh, and a signed order webhook.

**Architecture:** Pure helpers in `src/lib/wolt-api/` (config, signature, JWT, token lifecycle with injected deps). Supabase access for the three new RLS-locked tables in `src/lib/db/woltApi.js` via a secret-key client. Four route handlers under `src/app/api/wolt/`. One server component card on the admin Wolt page.

**Tech Stack:** Next.js 16 route handlers (JS), Supabase JS v2, Node `crypto`, plain-node check scripts in `scripts/verify/`.

**Spec:** `docs/superpowers/specs/2026-11-26-wolt-api-connection-design.md`

## Global Constraints

- Env: `WOLT_ENV` (`development`|`production`), `WOLT_CLIENT_ID`, `WOLT_CLIENT_SECRET`, `WOLT_REDIRECT_URL`, `WOLT_WEBHOOK_SECRET`, `WOLT_CRON_SECRET`, `SUPABASE_SECRET_KEY`.
- Token URL dev `https://integrations-authentication-service.development.dev.woltapi.com/oauth2/token`, prod `https://integrations-authentication-service.wolt.com/oauth2/token`.
- Integrate URL dev `https://developer.development.dev.woltapi.com/integrate`, prod `https://developer.wolt.com/integrate`.
- Orders base dev `https://pos-integration-service.development.dev.woltapi.com`, prod `https://pos-integration-service.wolt.com`; path `/v2/orders/{id}`.
- Refresh early margin 60 s; lock 30 s; loser polls 500 ms up to 10 s; keep-alive refresh when refresh token older than 7 days; state cookie 15 min, 32 hex chars.
- Signature: HMAC-SHA256, hex, header `wolt-signature`, timing-safe compare.
- Never log tokens or secrets. Never fetch a URL taken from webhook input.
- Owner rule: no commits unless asked (commit steps are skipped; changes stay on branch `wolt-api-connection`).

## Review Focus

1. Webhook with missing/wrong signature, or `WOLT_WEBHOOK_SECRET` unset → 401 / 503 and nothing stored. (Task 1 + Task 4 checks)
2. Wolt retries the same notification → one event row, still 200. (Task 4 check)
3. Two requests need a refresh at the same moment → exactly one Wolt token call. (Task 2 check)
4. Wolt rejects the refresh (`invalid_grant`) → row `broken`, lock cleared, error shown on the card. (Task 2 check)
5. Callback with missing or mismatched `state` → error redirect, no token exchange. (Task 3 check)

---

### Task 1: Config, signature, and JWT helpers

**Files:** Create `src/lib/wolt-api/config.js`, `src/lib/wolt-api/signature.js`, `src/lib/wolt-api/jwt.js`. Test `scripts/verify/wolt-api-helpers.check.mjs`.

**Interfaces — Produces:**
- `woltUrls(env = process.env.WOLT_ENV) -> { integrate, token, orders, env }`; throws on unknown env.
- `buildIntegrateUrl({ state, venueName }) -> string` (uses `WOLT_CLIENT_ID`, `WOLT_REDIRECT_URL`).
- `verifyWoltSignature(rawBody: string, header: string|null, secret: string) -> boolean`.
- `decodeJwtPayload(token) -> object`; `venueIdFromAccessToken(token) -> string|null` (`integration.venue_id`).
- `eventKey(notification, rawBody) -> string` (`notification.id` or `sha256:<hex>`).

- [ ] Step 1: Write checks: signature true for HMAC hex of body, false for wrong secret / tampered body / null header / different-length header; `venueIdFromAccessToken` on a fake JWT with `{integration:{venue_id:'v1'}}` returns `'v1'`, on garbage returns null; `woltUrls('development').token` equals the dev token URL; `woltUrls('x')` throws; `buildIntegrateUrl` contains `client_id`, encoded `redirect_url`, `state`; `eventKey({id:'n1'},'{}')==='n1'`, `eventKey({},'{}')` starts with `sha256:`.
- [ ] Step 2: Run `node --import ./scripts/verify/alias-loader.mjs scripts/verify/wolt-api-helpers.check.mjs` → fails (modules missing).
- [ ] Step 3: Implement the helpers.
- [ ] Step 4: Re-run → prints `wolt-api-helpers: all checks passed`.

### Task 2: Token lifecycle with single-flight refresh

**Files:** Create `src/lib/wolt-api/tokens.js`, `src/lib/db/woltApi.js`. Test `scripts/verify/wolt-api-tokens.check.mjs`.

**Interfaces — Consumes:** Task 1 `woltUrls`, `venueIdFromAccessToken`.
**Produces:**
- Store interface (implemented by `woltApi.js`, faked in checks): `readConnection() -> row|null`, `claimRefreshLock(venueId, refreshToken, untilIso) -> boolean`, `saveTokens(venueId, { access_token, access_expires_at, refresh_token, refresh_obtained_at }) -> void` (also clears lock, sets status active, clears last_error), `releaseLock(venueId) -> void`, `markBroken(venueId, message) -> void`, `upsertConnection(row) -> void`.
- `exchangeCode(code, { fetchImpl, now }) -> tokenRow` (form `grant_type=authorization_code`, `code`, `redirect_uri=WOLT_REDIRECT_URL`, Basic auth).
- `getAccessToken({ store, fetchImpl, now, sleep, force=false }) -> string`; throws `WoltNotConnectedError` when no row or status `broken`.
- `db/woltApi.js` also exports `insertWebhookEvent(row) -> 'inserted'|'duplicate'`, `markEventProcessed(key, error|null)`, `upsertApiOrder(row)`, `listUnprocessedOrderEvents(limit)`, `woltStore` (the store object). Uses a module-level client built from `SUPABASE_URL` + `SUPABASE_SECRET_KEY`.

- [ ] Step 1: Checks with a fake in-memory store (claim implemented as compare-and-set) and a counting fake fetch: valid token → no fetch; expired → one fetch and new pair saved; two concurrent `getAccessToken` calls on an expired token → fetch count 1, both get the new token; fetch returns 400 `invalid_grant` → `markBroken` called, lock released, error thrown; `force:true` refreshes a valid token.
- [ ] Step 2: Run check → fails.
- [ ] Step 3: Implement `tokens.js` (pure, deps injected) and `db/woltApi.js` (Supabase, not exercised by checks).
- [ ] Step 4: Re-run → `wolt-api-tokens: all checks passed`.

### Task 3: Schema and OAuth routes

**Files:** Modify `supabase-finance-schema.sql` (append section). Create `docs/wolt-integration/migration-2026-11-26-wolt-api.sql`, `src/app/api/wolt/oauth/start/route.js`, `src/app/api/wolt/oauth/callback/route.js`, `src/lib/wolt-api/callback.js`. Test `scripts/verify/wolt-api-callback.check.mjs`.

**Interfaces — Produces:** `handleCallback({ code, state, cookieState }, { exchange, store }) -> { redirect: string }` — pure decision logic used by the route.

- [ ] Step 1: SQL: three tables per spec, `alter table … enable row level security` on each, no policies. Same text in both files.
- [ ] Step 2: Checks: missing state → redirect contains `wolt_error=state`; mismatched → same; missing code → `wolt_error=code`; exchange throws → `wolt_error=exchange`; success → `upsertConnection` called with venue from token and redirect `/admin/wolt?wolt=connected`.
- [ ] Step 3: Implement `callback.js` and both routes (admin-only; start sets cookie `wolt_oauth_state`, httpOnly, sameSite lax, secure in prod, maxAge 900, then 302; callback deletes the cookie).
- [ ] Step 4: Run check → passes.

### Task 4: Webhook and keep-alive

**Files:** Create `src/lib/wolt-api/webhook.js`, `src/app/api/wolt/webhook/route.js`, `src/app/api/wolt/keepalive/route.js`. Test `scripts/verify/wolt-api-webhook.check.mjs`.

**Interfaces — Produces:** `handleWebhook(rawBody, signatureHeader, { secret, store, fetchOrder }) -> { status, body }`; `fetchOrder(orderId) -> object` built in the route from `woltUrls().orders` + `getAccessToken`.

- [ ] Step 1: Checks: no secret → 503, nothing stored; bad signature → 401, nothing stored; invalid JSON with good signature → 400; valid order notification → event inserted, `fetchOrder` called with `order.id`, order upserted, event marked processed, 200; same body again → `duplicate`, no second fetch, 200; `fetchOrder` throws → event marked with error, still 200; venue event (no id) → stored with `sha256:` key, no fetch.
- [ ] Step 2: Implement; route reads `await req.text()` and passes header `wolt-signature`. Order row fields: `order_id`, `venue_id`, `environment`, `order_number`, `status` (`order_status`), `placed_at` (`created_at`), `payload`.
- [ ] Step 3: Keep-alive route: 401 unless `x-cron-secret` equals `WOLT_CRON_SECRET`; force refresh if `refresh_obtained_at` older than 7 days; retry up to 20 unprocessed order events; return JSON summary.
- [ ] Step 4: Run check → passes.

### Task 5: Admin card and deployment config

**Files:** Create `src/app/admin/(dashboard)/wolt/WoltApiCard.js`. Modify `src/app/admin/(dashboard)/wolt/page.js`, `amplify.yml`, `.env.example`.

- [ ] Step 1: Card (server component) shows: not configured (env missing) / not connected / connected (venue id, env, access expiry, refresh age in days) / broken (last_error); link button to `/api/wolt/oauth/start`. Reads `?wolt=` / `?wolt_error=` banner from searchParams.
- [ ] Step 2: `amplify.yml` grep regex adds `SUPABASE_SECRET_KEY|WOLT_[A-Z_]+`. `.env.example` lists the new names with empty values.
- [ ] Step 3: Run all checks, `npm run lint`, `npm run build` → no errors.

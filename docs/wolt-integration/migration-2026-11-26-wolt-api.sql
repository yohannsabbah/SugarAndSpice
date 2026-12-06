-- ─────────────────────────────────────────────────────────────────────────────
-- Wolt partner API (2026-11-26)
-- OAuth tokens, webhook notifications and live orders. These tables hold
-- tokens and customer data: RLS is ON with NO policies, so the publishable
-- key cannot read them. The app reaches them only with SUPABASE_SECRET_KEY
-- (src/lib/db/woltApi.js). Additive only. Rollback:
--   drop table if exists wolt_api_orders, wolt_webhook_events, wolt_connection;
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists wolt_connection (
  venue_id             text primary key,                 -- Wolt venue id (JWT claim integration.venue_id)
  integration_id       text,
  environment          text not null check (environment in ('development', 'production')),
  access_token         text not null,                    -- valid 1 hour
  access_expires_at    timestamptz not null,
  refresh_token        text not null,                    -- valid 30 days, single use
  refresh_obtained_at  timestamptz not null,
  refresh_lock_until   timestamptz,                      -- single-flight refresh lock
  status               text not null default 'active' check (status in ('active', 'broken')),
  last_error           text,
  connected_at         timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
alter table wolt_connection enable row level security;

create table if not exists wolt_webhook_events (
  event_key     text primary key,                        -- notification id, or sha256:<body hash>
  type          text,                                    -- order.notification, courier.notification, …
  order_id      text,
  venue_id      text,
  order_status  text,                                    -- CREATED, PRODUCTION, READY, DELIVERED, CANCELED
  payload       jsonb not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,                             -- set once the full order is stored
  error         text
);
create index if not exists wolt_webhook_events_unprocessed
  on wolt_webhook_events (received_at) where processed_at is null;
alter table wolt_webhook_events enable row level security;

create table if not exists wolt_api_orders (
  order_id       text primary key,                       -- Wolt order id
  venue_id       text not null,
  environment    text not null,
  order_number   text,                                   -- human order number (repeats over time)
  status         text,                                   -- order_status from /v2/orders
  placed_at      timestamptz,
  payload        jsonb not null,                         -- full /v2/orders/{id} response
  first_seen_at  timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists wolt_api_orders_placed_at on wolt_api_orders (placed_at);
alter table wolt_api_orders enable row level security;

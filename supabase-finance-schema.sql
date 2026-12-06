-- Sugar & Spice — finance / dashboard schema (v1: Wolt slice)
-- Run this once in the Supabase SQL editor:
--   Supabase dashboard → SQL Editor → New query → paste this → Run
--
-- BEFORE RUNNING: also create a Storage bucket named `documents` (Private)
--   Supabase dashboard → Storage → New bucket → name=documents, Public=off
--
-- Conventions match the existing employees/shifts schema:
--   - uuid primary keys, gen_random_uuid()
--   - timestamptz not null default now() for audit columns
--   - Row Level Security enabled, "anon all" policies (UI guards access)
--
-- Safe to re-run: every statement is idempotent.


------------------------------------------------------------------------
-- 1. documents — every uploaded file, regardless of source
------------------------------------------------------------------------
create table if not exists documents (
  id              uuid primary key default gen_random_uuid(),
  uploaded_at     timestamptz not null default now(),
  file_path       text not null,                    -- path in Storage bucket
  file_name       text not null,
  source          text not null,                    -- 'wolt' | 'nayax' | 'bank' | 'card' | 'manual'
  doc_type        text not null,                    -- see notes below
  period_start    date,                             -- nullable: some docs are one-off
  period_end      date,
  parse_status    text not null default 'pending',  -- 'pending' | 'parsed' | 'error'
  parse_error     text,
  parsed_at       timestamptz,
  raw_meta        jsonb
);
-- doc_type values used in v1:
--   wolt_invoice_w2m   — Wolt → Merchant invoice PDF
--   wolt_invoice_m2w   — Merchant → Wolt invoice PDF
--   wolt_netting       — Netting report PDF
--   wolt_sales_pdf     — Sales detail PDF (order list)
--   wolt_csv_purchases — purchases CSV from Merchant portal
--   wolt_csv_items     — items CSV from Merchant portal

create index if not exists documents_source_period_idx
  on documents (source, period_start desc);
create index if not exists documents_status_idx
  on documents (parse_status) where parse_status <> 'parsed';


------------------------------------------------------------------------
-- 2. wolt_periods — one row per Wolt half-month period
------------------------------------------------------------------------
create table if not exists wolt_periods (
  id                      uuid primary key default gen_random_uuid(),
  period_num              int not null,             -- 1..24 within the year
  period_year             int not null,
  period_start            date not null,
  period_end              date not null,
  invoice_date            date,

  wolt_invoice_no         text,                     -- e.g. '4958141'
  merchant_invoice_no     text,                     -- e.g. '660009'
  netting_no              text,                     -- e.g. '700009'

  -- Sales side (from MERCHANT_TO_WOLT_INVOICE)
  gross_sales_excl_vat    numeric(12,2),
  gross_sales_vat         numeric(12,2),
  gross_sales_incl_vat    numeric(12,2),
  refunds_incl_vat        numeric(12,2) not null default 0,
  net_sales_incl_vat      numeric(12,2),            -- gross - refunds

  -- Fees side (from WOLT_TO_MERCHANT_INVOICE)
  wolt_fees_excl_vat      numeric(12,2),
  wolt_fees_vat           numeric(12,2),
  wolt_fees_incl_vat      numeric(12,2),

  -- Netting (from NETTING_REPORT)
  withholding_amount      numeric(12,2),
  withholding_pct         numeric(5,2) default 5,
  installments_amount     numeric(12,2) not null default 0,
  net_payout              numeric(12,2),

  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  unique (period_year, period_num),
  unique (period_start, period_end)
);

create index if not exists wolt_periods_dates_idx
  on wolt_periods (period_start, period_end);

-- Tracks which of the 4 source PDFs have been received for this period, so
-- the admin UI can show what's still missing. Set by the upload route each
-- time that document type is successfully processed for this period.
alter table wolt_periods add column if not exists w2m_received_at          timestamptz;
alter table wolt_periods add column if not exists m2w_received_at          timestamptz;
alter table wolt_periods add column if not exists netting_received_at     timestamptz;
alter table wolt_periods add column if not exists sales_report_received_at timestamptz;


------------------------------------------------------------------------
-- 3. wolt_period_fees — each fee line from the Wolt → Merchant invoice
------------------------------------------------------------------------
create table if not exists wolt_period_fees (
  id                  uuid primary key default gen_random_uuid(),
  period_id           uuid not null references wolt_periods(id) on delete cascade,

  fee_category        text not null,
  -- One of:
  --   commission_pickup, commission_delivery, commission_delivery_woltplus,
  --   commission_addons, per_order_woltplus,
  --   ad_campaign, vat_adjustment, missing_item, other

  description         text,                         -- raw line description
  units               int,                          -- e.g. 35 orders for per-order fee
  base_amount         numeric(12,2),                -- "מכירות" base for commission rows

  amount_excl_vat     numeric(12,2),
  vat_amount          numeric(12,2),
  amount_incl_vat     numeric(12,2),

  -- Ad-specific
  campaign_id         text,
  campaign_start      date,
  campaign_end        date
);

create index if not exists wolt_period_fees_period_idx
  on wolt_period_fees (period_id);
create index if not exists wolt_period_fees_category_idx
  on wolt_period_fees (fee_category);


------------------------------------------------------------------------
-- 4. wolt_deductions — installments / netting deductions (iPad lease, etc.)
------------------------------------------------------------------------
create table if not exists wolt_deductions (
  id                       uuid primary key default gen_random_uuid(),
  period_id                uuid not null references wolt_periods(id) on delete cascade,

  item_description         text,
  receipt_no               text,
  original_invoice_no      text,
  total_price_incl_vat     numeric(12,2),
  installment_num          int,                     -- "חלק" — which payment
  installment_amount       numeric(12,2),
  remaining_after_payment  numeric(12,2)
);

create index if not exists wolt_deductions_period_idx
  on wolt_deductions (period_id);


------------------------------------------------------------------------
-- 5. wolt_orders — one row per order (merged from PDF SALES_REPORT + CSV)
------------------------------------------------------------------------
create table if not exists wolt_orders (
  id                  uuid primary key default gen_random_uuid(),
  period_id           uuid not null references wolt_periods(id) on delete cascade,

  -- Identifiers (different in CSV vs PDF — both kept for joins/debugging)
  order_no_public     text,                         -- '#789' from CSV
  order_line_no       text,                         -- '10000805' from PDF

  -- Timing
  placed_at           timestamptz not null,
  delivered_at        timestamptz,

  -- Status / type
  status              text not null,                -- 'delivered' | 'rejected'
  channel             text not null,                -- 'delivery' | 'pickup'
  is_woltplus         boolean not null default false,

  -- Money
  price_incl_vat      numeric(10,2) not null,
  price_excl_vat      numeric(10,2),

  -- Reviews (from CSV)
  review_score        smallint,
  review_comment      text,
  review_attributions text[]
);

create index if not exists wolt_orders_period_idx
  on wolt_orders (period_id, placed_at);
create index if not exists wolt_orders_placed_idx
  on wolt_orders (placed_at);
create index if not exists wolt_orders_status_idx
  on wolt_orders (status) where status <> 'delivered';


------------------------------------------------------------------------
-- 6. items — normalized catalog (categorization layer)
------------------------------------------------------------------------
create table if not exists items (
  id              uuid primary key default gen_random_uuid(),
  merchant_sku    text,                             -- nullable; matches CSV when present
  display_name    text not null,                    -- normalized name (Hebrew or English)
  category        text,
  -- Categories the parser will auto-assign from name patterns:
  --   cake (incl. pastry), coffee_hot, coffee_cold, matcha, tea, mochi,
  --   soda, kids, bowl, food, merch, other
  -- (rules: inferCategory in src/lib/db/wolt.js)
  created_at      timestamptz not null default now()
);

create unique index if not exists items_sku_unique
  on items (merchant_sku) where merchant_sku is not null;
create index if not exists items_display_name_idx
  on items (display_name);


------------------------------------------------------------------------
-- 7. wolt_order_items — items parsed from the CSV "Items" free-text field
------------------------------------------------------------------------
create table if not exists wolt_order_items (
  id                    uuid primary key default gen_random_uuid(),
  order_id              uuid not null references wolt_orders(id) on delete cascade,
  item_id               uuid references items(id),

  item_name             text not null,              -- raw name as parsed
  merchant_sku          text,
  quantity              int not null,
  unit_price_incl_vat   numeric(10,2),
  line_total_incl_vat   numeric(10,2)
);

create index if not exists wolt_order_items_order_idx
  on wolt_order_items (order_id);
create index if not exists wolt_order_items_item_idx
  on wolt_order_items (item_id);


------------------------------------------------------------------------
-- 8. wolt_period_items — monthly item aggregates (from the items CSV)
------------------------------------------------------------------------
create table if not exists wolt_period_items (
  id                  uuid primary key default gen_random_uuid(),
  period_id           uuid references wolt_periods(id) on delete cascade,
  -- Note: the items CSV is whole-month, not per-period. We allow period_id null
  -- and use month_start to attach to a calendar month instead.
  month_start         date,                         -- first day of the month this aggregate covers
  item_id             uuid references items(id),

  item_name           text not null,
  merchant_sku        text,
  units_sold          int not null,
  revenue_incl_vat    numeric(12,2) not null
);

create index if not exists wolt_period_items_month_idx
  on wolt_period_items (month_start);
create index if not exists wolt_period_items_item_idx
  on wolt_period_items (item_id);


------------------------------------------------------------------------
-- Row Level Security
-- Same pattern as employees/shifts: enabled with permissive "anon all"
-- policies. App-level access control is handled by the admin PIN/login.
------------------------------------------------------------------------
alter table documents          enable row level security;
alter table wolt_periods       enable row level security;
alter table wolt_period_fees   enable row level security;
alter table wolt_deductions    enable row level security;
alter table wolt_orders        enable row level security;
alter table wolt_order_items   enable row level security;
alter table wolt_period_items  enable row level security;
alter table items              enable row level security;

drop policy if exists "documents anon all" on documents;
create policy "documents anon all" on documents
  for all using (true) with check (true);

drop policy if exists "wolt_periods anon all" on wolt_periods;
create policy "wolt_periods anon all" on wolt_periods
  for all using (true) with check (true);

drop policy if exists "wolt_period_fees anon all" on wolt_period_fees;
create policy "wolt_period_fees anon all" on wolt_period_fees
  for all using (true) with check (true);

drop policy if exists "wolt_deductions anon all" on wolt_deductions;
create policy "wolt_deductions anon all" on wolt_deductions
  for all using (true) with check (true);

drop policy if exists "wolt_orders anon all" on wolt_orders;
create policy "wolt_orders anon all" on wolt_orders
  for all using (true) with check (true);

drop policy if exists "wolt_order_items anon all" on wolt_order_items;
create policy "wolt_order_items anon all" on wolt_order_items
  for all using (true) with check (true);

drop policy if exists "wolt_period_items anon all" on wolt_period_items;
create policy "wolt_period_items anon all" on wolt_period_items
  for all using (true) with check (true);

drop policy if exists "items anon all" on items;
create policy "items anon all" on items
  for all using (true) with check (true);


------------------------------------------------------------------------
-- 9. nayax_days — daily in-store revenue total
-- One row per calendar day. Source 'manual' for the legacy sales-data.json
-- backfill; 'nayax_csv' once daily exports start arriving.
------------------------------------------------------------------------
create table if not exists nayax_days (
  date            date primary key,
  revenue         numeric(12,2) not null,
  source          text not null default 'manual',  -- 'manual' | 'nayax_csv'
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
-- No extra index needed: the `date` primary key is a B-tree, which already
-- handles month-range queries (where date >= '2026-05-01' and date < '2026-06-01').


------------------------------------------------------------------------
-- 10. nayax_periods — one row per calendar month (Nayax monthly CSV bundle)
------------------------------------------------------------------------
create table if not exists nayax_periods (
  id                    uuid primary key default gen_random_uuid(),
  period_month          date not null,                  -- always first of month, e.g. 2026-05-01
  period_label          text,                           -- 'May 2026' (cached for display)

  -- Totals across all payment methods (from payments CSV grand total)
  gross_incl_vat        numeric(12,2),                  -- before refunds
  refunds_incl_vat      numeric(12,2) not null default 0,
  net_incl_vat          numeric(12,2),                  -- gross - refunds
  total_orders          int,
  refund_count          int not null default 0,

  -- Derived (cached for fast list queries)
  avg_ticket            numeric(10,2),
  units_sold            int,                            -- from items CSV grand total

  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  unique (period_month)
);

create index if not exists nayax_periods_month_idx
  on nayax_periods (period_month desc);


------------------------------------------------------------------------
-- 11. nayax_period_hours — 24 rows per month (hourly CSV)
------------------------------------------------------------------------
create table if not exists nayax_period_hours (
  id              uuid primary key default gen_random_uuid(),
  period_id       uuid not null references nayax_periods(id) on delete cascade,
  hour            smallint not null,                    -- 0..23
  revenue         numeric(12,2) not null default 0,
  orders          int not null default 0,
  avg_ticket      numeric(10,2),
  unique (period_id, hour)
);

create index if not exists nayax_period_hours_period_idx
  on nayax_period_hours (period_id);


------------------------------------------------------------------------
-- 12. nayax_period_payments — payment-method split (payments CSV)
-- Methods: 'cash', 'visa', 'mastercard', 'amex', 'diners', 'other'
------------------------------------------------------------------------
create table if not exists nayax_period_payments (
  id              uuid primary key default gen_random_uuid(),
  period_id       uuid not null references nayax_periods(id) on delete cascade,
  method          text not null,
  orders          int not null default 0,
  gross_incl_vat  numeric(12,2) not null default 0,
  refund_count    int not null default 0,
  refunds_incl_vat numeric(12,2) not null default 0,
  net_incl_vat    numeric(12,2) not null default 0,
  unique (period_id, method)
);

create index if not exists nayax_period_payments_period_idx
  on nayax_period_payments (period_id);


------------------------------------------------------------------------
-- 13. nayax_period_items — item × month aggregates (items CSV)
-- Mirrors wolt_period_items, but for in-store sales. Reuses items catalog.
------------------------------------------------------------------------
create table if not exists nayax_period_items (
  id                  uuid primary key default gen_random_uuid(),
  period_id           uuid not null references nayax_periods(id) on delete cascade,
  item_id             uuid references items(id),

  item_name           text not null,                    -- raw name as parsed (with emoji)
  merchant_sku        text,                             -- SKU column from CSV
  raw_category        text,                             -- Hierarchy column from CSV (e.g. '12 Hot Basics')
  units_sold          int not null,
  revenue_incl_vat    numeric(12,2) not null,
  avg_price_incl_vat  numeric(10,2),
  share_of_total      numeric(8,6)
);

create index if not exists nayax_period_items_period_idx
  on nayax_period_items (period_id);
create index if not exists nayax_period_items_item_idx
  on nayax_period_items (item_id);


------------------------------------------------------------------------
-- RLS for Nayax tables
------------------------------------------------------------------------
alter table nayax_days             enable row level security;
alter table nayax_periods          enable row level security;
alter table nayax_period_hours     enable row level security;
alter table nayax_period_payments  enable row level security;
alter table nayax_period_items     enable row level security;

drop policy if exists "nayax_days anon all" on nayax_days;
create policy "nayax_days anon all" on nayax_days
  for all using (true) with check (true);

drop policy if exists "nayax_periods anon all" on nayax_periods;
create policy "nayax_periods anon all" on nayax_periods
  for all using (true) with check (true);

drop policy if exists "nayax_period_hours anon all" on nayax_period_hours;
create policy "nayax_period_hours anon all" on nayax_period_hours
  for all using (true) with check (true);

drop policy if exists "nayax_period_payments anon all" on nayax_period_payments;
create policy "nayax_period_payments anon all" on nayax_period_payments
  for all using (true) with check (true);

drop policy if exists "nayax_period_items anon all" on nayax_period_items;
create policy "nayax_period_items anon all" on nayax_period_items
  for all using (true) with check (true);


------------------------------------------------------------------------
-- 14. payment_methods — registry of all ways money leaves the business.
-- Credit cards (one row per card last4), cash, bank transfer, standing
-- order, etc. is_business=false means charges on it are excluded from P&L.
------------------------------------------------------------------------
create table if not exists payment_methods (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null,                   -- 'credit_card' | 'cash' | 'bank_transfer' | 'standing_order' | 'other'
  display_name    text not null,                   -- 'MAX Back 6410'
  card_last4      text,                            -- '6410' (CC only)
  issuer          text,                            -- 'max' | 'cal' | 'isracard' | 'amex' | null
  is_business     boolean not null default true,
  notes           text,
  created_at      timestamptz not null default now(),
  unique (card_last4, issuer)                      -- one row per real-world card
);

create index if not exists payment_methods_kind_idx on payment_methods (kind);


------------------------------------------------------------------------
-- 15. expense_documents — every uploaded statement file
------------------------------------------------------------------------
create table if not exists expense_documents (
  id                 uuid primary key default gen_random_uuid(),
  uploaded_at        timestamptz not null default now(),
  file_name          text not null,
  source             text not null,                -- 'max_xlsx' | 'cal_xlsx' | 'isracard_xlsx' | 'amex_xlsx' | 'manual'
  period_label       text,                         -- '06/2026' from MAX
  total_amount       numeric(12,2),                -- sum of charges (₪)
  row_count          int,
  cardholder         text,                         -- 'ג'ניפר אסתר סבח'
  parse_status       text not null default 'parsed',
  parse_error        text,
  raw_meta           jsonb
);

create index if not exists expense_documents_uploaded_idx
  on expense_documents (uploaded_at desc);


------------------------------------------------------------------------
-- 16. expenses — one row per charge / payment outgoing
------------------------------------------------------------------------
create table if not exists expenses (
  id                  uuid primary key default gen_random_uuid(),

  -- when
  transaction_date    date not null,               -- when the purchase happened
  billing_date        date,                        -- when it hit the bank (CC charge date)

  -- what
  vendor              text not null,               -- raw merchant name as imported
  vendor_normalized   text,                        -- lowercased / stripped, for matching rules
  description         text,

  -- money
  amount              numeric(12,2) not null,      -- always positive (it's an expense)
  currency            text not null default 'ILS',
  amount_original     numeric(12,2),
  currency_original   text,

  -- categorization
  category            text not null default 'other',
  -- Valid categories (kept in sync with src/lib/db/expenses.js):
  --   cogs_food, cogs_supplies, equipment, rent, salary, utilities,
  --   marketing, transport, fees, professional, taxes, insurance,
  --   personal, other
  source_category     text,                        -- raw category MAX/CAL/etc. provided

  is_business         boolean not null default true,

  -- how it was paid
  payment_method_id   uuid references payment_methods(id),
  transaction_type    text,                        -- 'regular' | 'deferred_30' | 'installments_N' | 'foreign'

  -- provenance
  source_doc_id       uuid references expense_documents(id) on delete set null,
  source_row_hash     text,                        -- hash for dedup across re-imports

  -- notes / tags
  notes               text,
  tags                text[],

  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists expenses_transaction_date_idx
  on expenses (transaction_date desc);
create index if not exists expenses_category_idx
  on expenses (category);
create index if not exists expenses_payment_idx
  on expenses (payment_method_id);
-- dedup: re-uploading the same statement should be safe.
create unique index if not exists expenses_source_dedup
  on expenses (source_doc_id, source_row_hash)
  where source_doc_id is not null and source_row_hash is not null;


------------------------------------------------------------------------
-- RLS for expense tables
------------------------------------------------------------------------
alter table payment_methods    enable row level security;
alter table expense_documents  enable row level security;
alter table expenses           enable row level security;

drop policy if exists "payment_methods anon all" on payment_methods;
create policy "payment_methods anon all" on payment_methods
  for all using (true) with check (true);

drop policy if exists "expense_documents anon all" on expense_documents;
create policy "expense_documents anon all" on expense_documents
  for all using (true) with check (true);

drop policy if exists "expenses anon all" on expenses;
create policy "expenses anon all" on expenses
  for all using (true) with check (true);


------------------------------------------------------------------------
-- 17. bank_transactions — parsed from Bank Hapoalim PDF statement exports
-- Flat and self-contained: no parent statement/document row, because one
-- upload can span any date range and dedup is global by row hash.
------------------------------------------------------------------------
create table if not exists bank_transactions (
  id                uuid primary key default gen_random_uuid(),
  txn_date          date not null,
  description       text not null,          -- raw, as printed in the statement
  amount            numeric(12,2) not null, -- signed: + credit/inflow, - debit/outflow
  balance_after     numeric(12,2),
  category          text not null,
  footnote_code     text,                   -- raw '1'/'2' marker from the source; meaning unestablished, unused
  source_row_hash   text not null unique,   -- sha256(date|description|amount|balance_after), truncated
  created_at        timestamptz not null default now()
);

create index if not exists bank_transactions_date_idx
  on bank_transactions (txn_date);
create index if not exists bank_transactions_category_idx
  on bank_transactions (category);


------------------------------------------------------------------------
-- RLS for bank tables
------------------------------------------------------------------------
alter table bank_transactions enable row level security;

drop policy if exists "bank_transactions anon all" on bank_transactions;
create policy "bank_transactions anon all" on bank_transactions
  for all using (true) with check (true);


------------------------------------------------------------------------
-- 18. receipts — receipt photos captured from the employee screens
-- One row per photo. The image lives in S3 under receipts/{MM}_{YYYY}/.
-- Extracted fields stay null until the OCR step fills them; a blurred
-- photo may never fill them, and the admin page corrects them by hand.
------------------------------------------------------------------------
create table if not exists receipts (
  id                uuid primary key default gen_random_uuid(),

  -- storage
  s3_key            text not null,
  file_name         text not null,
  image_sha256      text not null unique,   -- blocks a double upload of one photo

  -- provenance
  uploaded_at       timestamptz not null default now(),
  uploaded_by       uuid references employees(id) on delete set null,

  -- extracted, all nullable: a blurred photo yields nothing
  purchased_at      date,
  vendor            text,
  receipt_number    text,
  total             numeric(12,2),
  currency          text not null default 'ILS',

  -- derived
  vat_rate          numeric(5,4) not null default 0.18,
  vat_amount        numeric(12,2),

  -- lifecycle
  parse_status      text not null default 'pending',  -- pending | parsed | error | reviewed
  parse_error       text,
  parsed_at         timestamptz,
  reviewed_at       timestamptz,
  ai_confidence     text,                             -- high | low
  raw_extraction    jsonb,                            -- what the model returned, verbatim

  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists receipts_purchased_at_idx
  on receipts (purchased_at);
create index if not exists receipts_uploaded_at_idx
  on receipts (uploaded_at);
create index if not exists receipts_status_idx
  on receipts (parse_status) where parse_status <> 'reviewed';

-- Added for extraction (2026-10-23): the printed time, and the duplicate mark.
-- A duplicate is kept, greyed on the admin page, and left out of exports.
alter table receipts add column if not exists purchased_time time;
alter table receipts add column if not exists duplicate_of uuid references receipts(id) on delete set null;
create index if not exists receipts_dup_lookup_idx
  on receipts (purchased_at, total);

-- Added 2026-10-24: what the receipt paid for (see src/lib/receipts/categories.js),
-- and second rows on one photo. A second row has no image hash, so
-- image_sha256 accepts null (unique still holds for the photo's own row).
alter table receipts add column if not exists category text;
alter table receipts alter column image_sha256 drop not null;
create index if not exists receipts_s3_key_idx
  on receipts (s3_key);

-- Added 2026-11-01: a receipt the owner paid for the home, not the business.
-- It stays out of the expense totals but goes to the accountant in the
-- exports, in its own home/ folder and marked in the CSV.
alter table receipts add column if not exists for_home boolean not null default false;

-- Added 2026-10-24 (later): the seller's business number (ח.פ / ע.מ), and the
-- owner's name and category for each business number. The model misreads
-- Hebrew store names but reads the number well, so one correction by the
-- owner names every later receipt from that business.
alter table receipts add column if not exists business_id text;

create table if not exists receipt_vendors (
  business_id  text primary key,
  vendor       text,
  category     text,
  updated_at   timestamptz not null default now()
);
alter table receipt_vendors enable row level security;
drop policy if exists "receipt_vendors anon all" on receipt_vendors;
create policy "receipt_vendors anon all" on receipt_vendors
  for all using (true) with check (true);


------------------------------------------------------------------------
-- RLS for receipts
------------------------------------------------------------------------
alter table receipts enable row level security;

drop policy if exists "receipts anon all" on receipts;
create policy "receipts anon all" on receipts
  for all using (true) with check (true);


------------------------------------------------------------------------
-- 19. recurring_expenses — a fixed amount that repeats every month
-- (rent, insurance, subscriptions). Not stored as one row per month: the
-- overview adds the amount to every month from start_month to end_month
-- (or to the current month while end_month is null). To change the amount,
-- set end_month on the old row and add a new row from the next month.
------------------------------------------------------------------------
create table if not exists recurring_expenses (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,                      -- 'Rent'
  category        text not null,                      -- same values as expenses.category
  amount          numeric(12,2) not null check (amount > 0),  -- what is paid each month (₪)
  includes_vat    boolean not null default false,     -- true: amount includes reclaimable VAT
  payment_method  text not null default 'transfer'
                  check (payment_method in ('cheque', 'transfer', 'card', 'cash', 'standing_order', 'other')),
  start_month     date not null check (extract(day from start_month) = 1),  -- first month, as YYYY-MM-01
  end_month       date check (extract(day from end_month) = 1),             -- last month, null = still active
  notes           text,
  created_at      timestamptz not null default now(),
  check (end_month is null or end_month >= start_month)
);

alter table recurring_expenses enable row level security;
drop policy if exists "recurring_expenses anon all" on recurring_expenses;
create policy "recurring_expenses anon all" on recurring_expenses
  for all using (true) with check (true);


------------------------------------------------------------------------
-- 20. other_income — income outside Nayax and Wolt, entered by hand:
-- a sale to a company for an event, paid by bank transfer or cheque.
-- The overview adds it to the Store column of its month.
------------------------------------------------------------------------
create table if not exists other_income (
  id              uuid primary key default gen_random_uuid(),
  received_on     date not null,                       -- date of the sale / invoice
  description     text not null,                       -- 'Event — Company X'
  amount          numeric(12,2) not null check (amount > 0),  -- amount received (₪)
  includes_vat    boolean not null default true,       -- true: amount includes the VAT owed
  payment_method  text not null default 'transfer'
                  check (payment_method in ('transfer', 'cheque', 'cash', 'card', 'other')),
  notes           text,
  created_at      timestamptz not null default now()
);

create index if not exists other_income_received_on_idx on other_income (received_on);

alter table other_income enable row level security;
drop policy if exists "other_income anon all" on other_income;
create policy "other_income anon all" on other_income
  for all using (true) with check (true);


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

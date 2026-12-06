# Public website — design

Date: 2026-12-05
Status: draft, awaiting owner approval

## 1. Intent and why

The shop at Natanzon 14, Haifa sells desserts today and wants to sell lunch
tomorrow. The owner is moving the business toward bowls, salads and soups,
with bagels and possibly dinner later. The shop has no public web presence
that it controls.

The owner's priority order is explicit:

1. Lunch bowls.
2. Big cake orders.
3. Poke catering for offices.

### Why a website, given the channels that already exist

The shop already sells through Wolt, and holds a Cibus terminal. It is joining
10bis. Those channels are not replaced by this site. The site exists to do
three things those channels cannot.

**Reason 1: the individual lunch order is not winnable here.**
An office worker near Natanzon eats lunch on a company meal card. That card
works on 10bis and Cibus only. It does not work on a private website. So this
site must not try to sell an individual bowl. It sells the decision, not the
transaction.

**Reason 2: the commission gap is the real money.**
Reported Israeli rates: roughly 5% for a Cibus card in shop, roughly 7% for
10bis in shop, roughly 27% for Wolt or 10bis delivery (Calcalist). Moving
lunch volume from delivery to in-shop card payment is worth more than any
feature on this site. The site supports that move by making people walk to
the shop.

**Reason 3: cakes and catering carry no commission at all.**
Big cake orders and office catering are conversations, not cart purchases.
They are high value, low volume, and scheduled in advance. Wolt cannot
express a date, a message on a cake, or a tray for twenty people. A form and
a callback serve them better than a checkout.

### Competitive position

- **הסלטייה, Natanzon 22.** The direct rival, on the same street. Open
  Sunday to Thursday 08:30-20:00, closed Friday and Saturday. Kosher. Sells
  on Wolt, on 10bis with a pickup menu, and on Bite.
- **Poke Van.** A chain with a Haifa branch. Runs its own ordering through
  Tabit, plus 10bis, plus its own domain.
- Both rivals are kosher. This shop is kosher, certified by the Haifa
  Rabbanut. Kashrut is parity, not an advantage.
- The shop rates well and is found rarely: 9.4 from 100 ratings on Wolt, 4.8
  from 53 votes on Restaurant Guru, about 2,600 Instagram followers from only
  41 posts.

## 2. Goals

1. Make an office worker within walking distance choose this shop at 12:30.
2. Capture big cake orders as structured enquiries, not phone notes.
3. Capture office catering enquiries for poke and trays.
4. Publish facts Google can read: address, hours, kashrut, menu, photos.
5. Keep the daily work near zero for shop staff.

## 3. Non-goals

- No cart and no online checkout for individual lunch items.
- No delivery. Delivery stays on Wolt.
- No meal-card payment. It is technically impossible off-platform.
- No account system or customer login.
- No blog, no newsletter, no loyalty scheme.
- No replacement for the Nayax POS or the existing admin.

## 4. Anti-goals

These would make the project a failure even if it shipped and worked.

- **A stale menu.** A lunch page showing yesterday's soup is worse than no
  page. The design must survive neglect.
- **A second admin.** Staff already use one admin. A separate place to log in
  will be abandoned.
- **A brochure site.** A page that only describes the shop adds nothing that
  Google Business Profile does not already do better and free.
- **Competing with Wolt on Wolt's ground.** Any feature that duplicates
  Wolt's delivery flow wastes effort.

## 5. Constraints

- **Technical.** Next.js 16 and React 19, Supabase, deployed on AWS Amplify
  app `d2z2ewd5e91pfj`, branch `main`. Next.js 16 has breaking changes; the
  builder must read `node_modules/next/dist/docs/` before writing code, per
  `AGENTS.md`.
- **Existing data.** The `items` table holds `id, display_name, merchant_sku,
  category, created_at`. It is a reporting catalog that joins Nayax and Wolt
  sales by SKU. It holds no price, description, photo or public flag.
- **Existing auth.** Admin access is a single shared password in
  `ADMIN_PASSWORD`, stored as a cookie. There are no user accounts.
- **Branch state.** `wolt-api-connection` is checked out and holds uncommitted
  work. This project must not disturb it.
- **Brand in flux.** The name "Sugar & Spice" is being changed because it says
  dessert, not lunch. No domain is owned yet. Instagram currently appears
  under at least two handles.
- **Hours.** Already encoded in `src/lib/openingHours.js`: Sunday to
  Wednesday 10:30-21:30, Thursday 10:30-23:30, Friday 10:00-18:00, Saturday
  closed. The site reads that file. It does not restate the hours.
- **Route collision.** `src/app/page.js` serves the employee shift app at `/`.
  The public home page needs `/`. See section 7.
- **The WhatsApp bridge cannot notify.** It is inbound only. It reads a
  WhatsApp group and posts to the app. It sends nothing out, and it runs on a
  separate always-on machine.
- **No staging branch.** `amplify.yml` and Amplify app `d2z2ewd5e91pfj` deploy
  `main` only.
- **Open routes.** `/`, `/employee` and `/tv` answer today with no login.
- **No photographs exist** that are fit for a lunch page.
- **Owner preference.** Ask before Supabase migrations, Amplify environment
  changes, commits and deploys.

## 6. Approaches considered

### A. Full ordering site inside the existing app

Public pages with a cart, pickup time slots, and Grow payment including Bit.
Reuses the items catalog, Supabase and the admin.

Rejected for now. It is weeks of work, and the one thing it adds over C — a
checkout — cannot serve the lunch customer, because that customer pays with a
meal card. The cakes and catering customers want a conversation. So the
checkout would be built for almost nobody.

### B. Buy an ordering platform

Tabit or similar, plus a thin marketing site. This is what Poke Van does.

Rejected. Monthly fee with quote-only pricing, the shop does not own the
order data, it duplicates the admin already built, and it sits awkwardly
beside the Nayax POS.

### C. Lunch shopfront plus two order forms — CHOSEN

A public site holding the menu, today's lunch, the shop facts, and two
structured forms: big cake orders and office catering. Orders land in the
existing admin. The individual lunch order is deliberately pushed to Cibus,
10bis and the counter.

Chosen because it matches how the money actually moves, it is small enough to
ship before the rebrand lands, and it can grow into A later if real demand for
a checkout appears.

## 7. Decisions made

### Decided by the owner

- Approach C.
- The full menu appears on the site.
- The menu is maintained **by hand**, not synced from the Wolt API. The owner
  accepted the daily-upkeep risk after it was raised.

### Decided by me, open to correction

- **One app, one deployment.** Public routes live in the existing Next.js app
  beside `/admin`. No second project, no second host. It reuses Supabase, the
  admin session and the Amplify pipeline.
- **Hebrew first, with RTL layout. English second.** The customer is an office
  worker near Natanzon. English exists for the dessert and tourist audience.
- **A separate `menu_items` table, keyed to `items.id`.** The `items` table is
  a reporting catalog. Marketing fields do not belong in it. The new table
  holds public name in both languages, description, price, photo, section,
  sort order, a published flag and a sold-out flag.
- **Menu upkeep is by exception, not by daily entry.** Published items stay
  visible until someone marks them sold out. A dated "today's lunch" block is
  optional and degrades to the standing bowl list when empty. This is how the
  design survives the stale-menu anti-goal under hand maintenance.
- **Forms, not carts.** Cake and catering requests write a row and notify the
  shop. No payment is taken on the site. Payment happens at collection, or by
  a Grow payment link the shop sends by hand.
- **Brand-neutral build.** Shop name, logo, domain and social links come from
  one configuration file, so the rebrand is a config change and not a rewrite.
- **The employee app moves to `/employee`.** The public home page takes `/`.
  The `/employee` route already exists, so the move is small. Staff who
  bookmarked `/` must be told once. This needs the owner's agreement because
  it changes a daily staff habit.
- **Merge to `main` behind a flag, with `noindex`.** There is no staging
  branch. Public routes merge to `main` early, hidden behind an environment
  flag and `noindex` headers, so work is never blocked for weeks. The flag
  turns on when the name and domain land. Nothing reaches Google before then.
- **English covers the menu and the shop facts only.** Both forms, and the
  cake and catering copy, are Hebrew in phase one. Full bilingual roughly
  doubles the copy somebody must write before launch, for an audience that is
  not the lunch customer.
- **Hours come from `openingHours.js`.** One source, already used by the app.

## 8. Scope

### Public pages

1. **Home.** What the shop is now, today's lunch, the walk-in facts: address,
   hours, kashrut, how close you are. Links to Wolt, Cibus and 10bis.
2. **Menu.** The full menu by section, Hebrew and English, with prices and
   photos. Sold-out items shown as unavailable, not hidden.
3. **Cakes.** The big-cake story, examples, and the order form.
4. **Catering.** Poke and tray catering for offices, and the enquiry form.
5. **Contact and find us.** Map, hours, parking, phone, Instagram.
8. **Accessibility statement**, under IS 5568. Israeli business sites publish
   one. It is cheap during the build and expensive to retrofit.
9. **Privacy notice**, because both forms collect personal data. With it, a
   consent line on each form and a retention rule that deletes old requests.

### Admin pages

6. **Menu editor.** Publish, hide, reorder, edit price and text, mark sold
   out, upload a photo.
7. **Requests inbox.** Cake and catering requests, with status.

### Forms

- **Cake order:** name, phone, pickup date and time, cake type, size, message
  on the cake, allergies, notes.
- **Catering enquiry:** company, contact, date and time, head count, budget,
  kashrut confirmation, delivery or collection, notes.

Both send a notification to the shop and show the customer a clear next step
and a response time.

## 9. Left to the builder

- Table and column names, migrations, and RLS policy shape, following the
  project's existing Supabase conventions.
- Photo storage. S3 is already used for receipts and TV media; reuse that
  pattern unless there is a reason not to.
- The notification channel for new requests. The existing WhatsApp bridge
  cannot be used, because it only receives. Email is the realistic default.
  Any outbound WhatsApp would be new infrastructure and is out of scope.
- Component structure, styling approach and how far to reuse `globals.css`.
- Structured data markup for Google, and the sitemap.
- Which of the 235 catalogued items appear publicly. Syrups, beer and retail
  stock almost certainly should not. The owner must curate this list; the
  builder provides the tool, not the selection.

## 10. Risks

- **The menu goes stale.** Accepted by the owner. Mitigated by publish-once,
  mark-sold-out-by-exception.
- **No photographs.** The lunch page and the Google profile both depend on
  them. Nothing ships well without a photo session. This is the hardest
  external dependency.
- **The rebrand is not finished.** The site can be built now, but it should
  not launch under a name that is about to change. Domain and name must land
  before launch.
- **Moving the employee app off `/` disrupts staff.** One announcement fixes
  it, but it must happen on purpose, not by surprise.
- **Access to customer data is too wide.** One shared `ADMIN_PASSWORD` opens
  the finance admin. If staff must read the requests inbox, they also get the
  finances. Narrowing that is new auth work, not yet scoped.
- **The Wolt venue may be classified as retail.** If so, the bowls do not
  compete on Wolt's Restaurants tab. This is outside the site's scope, and it
  is worth more than the site. It is being checked separately with Wolt.

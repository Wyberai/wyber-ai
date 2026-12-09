# Roadmap: from prompt-to-code to prompt-to-app (written 7 Dec 2026)

Goal: what WyberAi builds is a business that still works tomorrow, for a stranger, with money and data in it.
Status tags: **exists** (seen in code), **partial**, **missing**, **verify** (not checked). Facts about outside services are
marked where they are from memory. Execute one step at a time; each step ends with a test on a preview and a line here.

## Findings that shape the order (checked in code, 7 Dec)

- **Data for generated apps today has three shapes, and only one is real.**
  1. In-memory seed data (`useState`): the default for web apps. Looks real, forgets everything on reload. (docs/webapp-95-spec.md, 13 Nov)
  2. WyberCloud: **one billed Google Cloud SQL server per database**, insert-only through `public_` tables, no read-back, no login.
     Creation is **paused** (1 Dec) after 30 of 31 records sat in "provisioning". Not a base to build on.
  3. The customer's **own Supabase** (OAuth connect, free tier, created in their organisation). When connected, the generator
     already writes real `supabase.auth` sign-in, `user_id` columns and row-level-security policies. This is the real path.
- `provision-supabase` (creating projects in our own organisation) is **disabled on purpose**: it put customer databases on our bill.
  Its own comment says a managed offering must charge credits per project and a monthly upkeep first.
- Supabase OAuth has **never been run end to end on a real consent screen** (earlier test notes). Connect has to be done on
  wyberai.com, not on a preview (the app address points at the live site).
- A booking backend kit (tables, functions, screens, install) exists for one module only.

## Decisions (agreed by founder, 7 Dec)

1. **One database per app, owned by the customer** (their Supabase), not one shared multi-tenant database. Keeps the no-lock-in
   promise, zero cost to us, no data-processor liability, and one missing policy cannot expose everyone.
2. **Managed "we host it" data later, priced in credits** (per project plus monthly upkeep), only after step 1 is proven.
3. **Keep the stack** (React, Vite, Tailwind, Supabase). No move to Next.js.
4. **No self-hosted model.** The two-model rule stays.

## The list

### Layer 1: real data and accounts
1. Managed-or-owned database per app with login, read-back, per-user row-level security. *partial*
   - 1a. Say honestly what an app's data is today (in memory / browser only / insert-only / real database with login). **Built 7 Dec: "Data readiness" action.**
   - 1b. Make Connect Supabase one click and proven on a real consent screen. *needs founder: consent screen, Connect on wyberai.com*
   - 1c. Prove persistence in a browser: create a record, reload, still there; a second user cannot see it. *verify-app `--flow` exists; needs a connected test project*
   - 1d. Offer the connect step inside the build flow, before the app is called finished, for any app that needs data.
2. Roles and permissions (owner, staff, client). *built 7 Dec: "Add team, CRM and client portal" kit; rules tested on real Postgres, screens in real Chrome with a stand-in database; not yet on a real Supabase project. Same day: automatic check after a build (flag NEXT_PUBLIC_AUTO_CHECK), database copy download, private test link*
3. File storage (uploads, documents, images). *partial: built 7 Dec, Data readiness now reads uploads (never saved, stored as text, no storage rules in the project, private-looking documents on public links, no type or size limit); live bucket not checked*
4. Safe schema changes on live data (never drop customer rows). *partial: built 7 Dec, destructive SQL is held back and explained; no automatic backup or confirm button yet*
5. Realistic starter data. *exists (Actions: sample data)*

### Layer 2: rails every business needs
6. Payments: checkout, subscriptions, webhooks, tax, invoices (Dodo, Stripe, Razorpay). *built 7 Dec: one-off and monthly/yearly subscriptions, member status and cancel (needs migration 20261207160000); never run with real provider keys; tax and invoices not built; phone apps not covered. Phone apps got one-touch JavaScript crash reports the same day. Also 7 Dec: numbered invoices (tax inclusive, not for Dodo), phone usage counting, one-click Sentry / Google Analytics / PostHog / WhatsApp button, and security fixes in the switched-off phone backend and integrations*
7. Transactional and outbound email (Continuum) and WhatsApp (Sendkar). *pieces exist; verify*
8. Scheduled jobs (reminders, recurring work). *partial: built 7 Dec, daily "unfinished checkouts" email to the shop owner (never to the visitor, because an order's address is typed by the visitor and unchecked). Also built 7 Dec: one-click buyer opt-in, the paid buyer's receipt has a signed link to a confirmation page; pressing its button schedules ONE reorder email 30 days later (needs migration 20261207110000_app_reminders.sql). Per-app custom jobs still missing*
9. Owner notifications. *partial (lead emails from `public_` forms exist)*

### Layer 3: proof that it works
10. A blueprint step before code (tables, roles, flows, rules) that the person approves. *partial (plan mode)*
11. Run the app after building: type-check, build, real browser flow. *partial: built 7 Dec, "Run it in a real browser" action (published page at phone and desktop width, errors, blank screen, overflow, presses safe buttons), tested against local Chrome; not yet run on Vercel's browser, and not automatic after a build. Also built: "Ready for customers?" action and order CSV download*
12. Security gate: row-level security on every table, no keys in the browser. *partial (scans, Actions)*
13. Repair loop. *exists; needs 11 to know what is broken*

### Layer 4: day 2
14. Project memory. *partial*
15. Production error capture, diagnosis, one-click verified patch and rollback. *missing*
16. Backups and restore of the customer's data. *missing (a WyberCloud restore route exists)*
17. Staging versus live. *missing*
18. Uptime, logs, health page. *missing (WyberCloud logs and health routes exist)*

### Layer 5: business modules on one model
19. CRM, outbound, client portal, quote-to-cash, bookings and ops, AI receptionist as snap-together modules. *pieces exist internally; missing as customer modules*
20. A shared data model so modules talk to each other (per customer app, see decision 1). *design needed*

### Layer 6: going live
21. Domain, SSL, email domain, SEO, analytics, legal and cookie pages. *mostly exists*
22. Crowd handling. *partial (published-page cache shipped in v1.5; no load test)*

### Layer 7: ownership and trust
23. GitHub and SQL export, no lock-in. *mostly exists*
24. Audit log, data region, privacy handling. *missing*

### Layer 8: media
25. Async Seedance video (hero loops, reels, image-to-video). *missing*

### Layer 9: business model
26. Pricing for running apps (database, jobs, email, bandwidth). *founder decision; credit policy is frozen*

## Order
1. Layer 1 (1a done, then 1b, 1c, 1d). 2. Step 11 automatic run-and-prove. 3. Payments and email wired by default (6, 7).
4. One module end to end (quote-to-cash) to prove the pattern. 5. Layer 4. 6. Other modules, then video.

## Log
- 7 Dec: roadmap written. 1a built (Data readiness action, 40 credits), local, not pushed.
- 7 Dec: decisions 1-4 agreed. 1d built: after a build, an app with sign-in or business records whose data stays in memory or in the browser gets a "Save your data: connect a database" button in the chat's next-step row (opens Connect Supabase). Shared helper `src/lib/data-mode.ts`; Data readiness now recognises the platform's local-first store (wyber-store) as browser-only. Not yet seen on a preview.
- 7 Dec: step 4 (partly) built: `src/lib/sql-safety.ts`. Both apply-schema routes now hold back SQL that drops tables or columns, truncates, deletes or updates with no condition, disables row-level security or opens write access to everyone; the chat explains what was held back and that nothing changed. Still missing: a confirm button, an automatic data backup before a risky change.
- 7 Dec: the schema a build writes is now kept in the project as supabase/schema.sql (src/lib/schema-file.ts, wired in ChatPanel step 4c), so exports have their tables, the database can be rebuilt, and Data readiness can see it. Later changes append under a dated comment; SQL held back by the safety guard is not recorded. Before this the SQL lived only in chat.

## Layer 2 finding (7 Dec): payments and email need a place to run server code first
- The one-touch integrations (`/api/integrations`, off unless INTEGRATIONS=on) write a server function into the project (`api/integrations/<name>.ts`) and a client that calls `/api/integrations/<name>` on the app's own address. That works only where the project's `api/` folder runs: after Deploy to the customer's own host (Vercel, Netlify). A web app published at wyberai.com/app/<slug> is served as a page in a sandbox; the only server code it can reach is `/api/public/cloud-insert`.
- The catalog has **no payments** (no Stripe, Razorpay, Dodo) and no Continuum or Sendkar. It is also the wrong shape for payments: a generic "call any allowed path" proxy that anyone on the internet can reach would let a visitor create a checkout for any amount. Payments need server-defined prices, a signature-checked webhook and an orders table.
- The mobile backend (flag MOBILE_BACKEND) already solves "keys stay on our server": the app calls a platform gateway with a project token. That is the model to extend to published web apps.
- **Decision needed before building steps 6, 7, 8:** where does server-side code for a customer's app run? Recommended: a platform-hosted function gateway (per-project token, vaulted keys, a fixed list of actions such as create-checkout from a price table, receive-webhook, send-email, schedule), extended from the mobile gateway to published web apps. Alternative: only on the customer's own host after Deploy (no new platform risk, but "publish" apps cannot take money).
- 7 Dec: **platform function gateway, first slice built (payments).** Decision agreed: published web apps call a platform gateway instead of running server code.
  - `POST /api/app-fn` (CORS open, no cookies, off unless NEXT_PUBLIC_APP_FUNCTIONS=on): actions `checkout.create`, `checkout.confirm` (Razorpay signed receipt), `checkout.status`. Price comes only from the owner's `app-functions.json` (item key + quantity from the browser, nothing else); order ceilings; per-visitor rate limit; unpublished projects answer 404.
  - `POST /api/app-fn/webhook/<provider>/<projectId>`: signature-checked (Stripe `Stripe-Signature` with a 5-minute window, Razorpay `X-Razorpay-Signature`), amount and currency must equal the order or it is recorded as `mismatch`, repeated messages change nothing.
  - Owner: `POST/GET /api/app-functions/payments` (owner only, not collaborators): checks the keys with the provider, saves them encrypted in the vault as `PAY_*`, writes `app-functions.json` and `src/lib/app-functions.ts` (`buy(item)`, `orderStatus(id)`), returns the webhook address; GET lists state and the latest orders.
  - Copies (duplicate, MCP duplicate, from-template) get their client file detached so they cannot take payments for the original's shop.
  - Migration `supabase/migrations/20261207100000_app_orders.sql` (table `app_orders`, row-level security on, no policy).
  - **Not done:** no panel in the editor to connect payments yet; the builder does not yet write `app-functions.json` or call `buy()` in generated stores; Dodo Payments, email, scheduled jobs not built; nothing tested with real provider keys (only signatures and flows against stand-ins). To try it: apply the migration, set NEXT_PUBLIC_APP_FUNCTIONS=on, connect test keys through the route.
- 7 Dec: gateway wired into the editor. One switch for both sides: `NEXT_PUBLIC_APP_FUNCTIONS=on` (server routes and panel read the same variable, so there is no mismatch). The Payments tab (General and Developer view) now shows "Take payments from your published app" in place of the old Stripe and Razorpay cards (Lemon Squeezy and PayPal stay): provider, currency, items with prices, keys, Connect. After connecting: items and webhook address, "Add Buy buttons to my app" (sends a prompt to the builder that uses `src/lib/app-functions.ts`), latest orders. Prices and keys can be changed later without retyping keys already saved. Seen working in the sandbox editor (form, validation, provider switch); not run against a real account or a real publish.
- 7 Dec: receipts. When a payment is first confirmed (Razorpay signed receipt or either provider's webhook, amount and currency matching) the buyer gets a receipt (if they gave an address, or Stripe's checked customer email) and the owner gets "You made a sale". Sent through the shared mail transport from hello@wyberai.com, once per order, never because a visitor asked (so the gateway cannot be used to mail someone else), never for a mismatch, and a failed send never changes the order. This is roadmap step 7 for the payment case only; sending from the owner's own domain (Continuum) and visitor-triggered mail are not built.
- 7 Dec: Dodo Payments added to the gateway (merchant of record, so it handles tax and VAT for the seller). The owner creates a product in Dodo for each item and puts its id (pdt_...) in the price list with the same price; the app sends only the product id, quantity and our order id, so the buyer cannot change the price. Test and live modes use Dodo's two addresses. Webhooks use Standard Webhooks (signature checked against the svix library in tests); `payment.succeeded` settles the order, `payment.failed` fails it. The amount is not compared for Dodo (Dodo can add tax or show another currency; the price is the Dodo product's). The webhook secret is required for Dodo, because there is no receipt the browser can hand back. Checkout opens in a new tab and returns to `?paid=<order id>`. The Dodo fields in the panel have not been looked at in a browser; nothing has run against a real Dodo account.
- 7 Dec: 'Payments readiness' action added to Actions (Ship, 40 credits): says whether an app that looks like a shop really takes money (fake Pay buttons that show success, card-number fields, buy() for items not in the price list, payments not connected, detached copies, payment code that runs in the visitor's browser). Code check only; it does not move money and a real test payment is still needed.
- 7 Dec: 'Fill from my app' in the Payments form reads the products already in the app's code (objects with a name or title and a price) and prefills the item rows, so the price list does not have to be typed again. The owner reviews every row before connecting; Dodo still needs its product ids added by hand. Logic is unit tested; in the sandbox the button works and reports 'no products found' for the sample app, but a positive fill has not been seen in the browser.
- 7 Dec: after publishing, a plain 'Before you share this link' box in the share window lists up to four notices when the app looks finished and is not: a Pay button that only pretends, card-number fields, a shop with nobody able to pay, Buy buttons that will fail, or records kept only in each visitor's browser. Each has a link to the fix (Payments tab or Connect a database). It never blocks a publish. Logic in src/lib/publish-notices.ts (tested); the box has not been seen in a browser.
- 7 Dec: first scheduled job. Mondays 04:30 UTC (vercel.json) /api/cron/app-sales-digest emails each shop owner a 'Your week in sales' summary of the last seven days from their published apps: confirmed sales, totals per currency, best sellers, and a note for payments that did not match the price (not counted). Owner's own account address only, respects the email opt-out, off with the payments switch, ?dry=1 to preview. Visitors cannot trigger it. Decision taken without asking: this is the safe first 'scheduled job' because it needs no visitor-supplied address or time; reminders to buyers and recurring jobs on a customer's own data are still not built.
- 7 Dec: no-lock-in honesty for payments. A download or GitHub push of an app that takes payments through the gateway now includes docs/PAYMENTS.md: what the app depends on (a WyberAi address, keys kept in the owner's vault, prices from app-functions.json), the item list, and the steps to run the same thing on the owner's own server. Not written for a project without payments or for a detached copy.
- 7 Dec: roles, decided without asking and kept deterministic. (1) Data readiness now flags 'role-self-escalation' (high): a table with a power column (role, is_admin, plan, tier, credits, balance and similar) and a policy that lets each person edit their own row, unless that column is revoked. It names the column and the fix (revoke update on the column, or keep it server-only). (2) The builder's two Supabase prompt blocks now tell it not to let people promote themselves (separate server-only role table with a security definer check, or revoke update on the column, never decide admin in the browser). The prompt change has not been tried against a real build.
- 7 Dec: security review of the gateway found one real gap and it is fixed. A signed Dodo payment was trusted for any order id in its metadata without checking what was bought, so a payment for a cheaper product carrying an expensive order's id could have settled that order. Now a Dodo payment settles only if its cart is exactly this item's product in the ordered quantity, and (when reported in the order's currency) not below the price; otherwise the order is recorded as mismatch and no receipt is sent. The event field names (product_cart, total_amount, currency) are inferred from the platform's own Dodo code and must be confirmed with one real Dodo test payment; if Dodo names them differently, real payments will show as mismatch (safe, but visible).

# Agentic websites: plan and effort estimates (draft, Dec 12 2026)

Status: founder decisions recorded in section 6 (Dec 12). Nothing here is built. Estimates are rough and assume one engineer working with AI help (as we do now), counted in working days of focused build including tests. They are not commitments.

## 1. Why
Visitors are increasingly assistants acting for a person, not people reading pages. Vendor reports put automated traffic anywhere from about 40% to 66% of requests depending on the sample (Mintlify, TechRadar, Dark Visitors; all sell bot or analytics products). Browser makers are standardising a way for a page to publish its actions as tools (WebMCP; support is a preview or flag, status unsettled). Payments are splitting into layers (AP2 authorization; ACP and UCP checkout; card-network agent identity) with no single winner. `llms.txt` is a weak bet (Ahrefs: 97% of files get no traffic), so it is a cheap extra, not a pillar.

Aim: every site WyberAi builds can be found, understood and used by an assistant, and can act as an agent itself (answer, quote, book, follow up) under limits the owner sets.

## 2. What already exists (from a quick look, to be confirmed before work starts)
- SEO scan and audit routes and a structured-data (JSON-LD) path in generate/publish.
- A first project-agent module (gateway, policy, tools, memory store) on branch `feat/project-agent-step1` in the main checkout (uncommitted there). Reuse its policy and gateway ideas; do not name the older product it derives from.
- Component library and the new preview surface (this branch).
Not found: any WebMCP or agent tool endpoint, agent-traffic analytics, agent test bench.

## 2b. Progress
- Item 1 (action list) built: lib/agent-ready, agent-actions.json served per site.
- Item 2 (agent endpoint) built: /api/site-agent/{projectId} (MCP over HTTP: initialize, ping, tools/list, tools/call), honest delivery results, and WebMCP registration (page script on a site's own address, shell component on wyberai.com/app/{slug}). Item 3 (machine-readable facts) built: lib/agent-ready/facts.ts reads contact, address, hours and prices from the publish-time snapshot with evidence, checks existing JSON-LD, adds JSON-LD only where a site has none, serves business-facts.json and puts the facts at the top of llms.txt. Item 5 (agent test bench) built: lib/agent-ready/bench.ts acts as an outside assistant against the public addresses (test mode, nothing sent), POST /api/agent-test for the owner, plain-text report. Item 4 (readiness score) built: an AI assistants panel in the editor next to the SEO tools (components/editor/AgentReadyPanel.tsx) shows a 0 to 100 score from the bench and one button per fix. Fixes ask the builder (normal chat edit), point to Business plugins, or say press Publish; nothing publishes or edits by itself. Nothing pushed.

## 2c. Concierge (item 6) built, OFF by default
- lib/agent-ready/concierge: grounded in the site's own facts and action list; the model (CHEAP_MODEL only) can only PREPARE a request; the visitor presses Send on a summary; a sealed token carries exactly what was shown; every field is checked against the action list; false promises in replies are removed; limits per visitor and per day.
- Needs SITE_CONCIERGE=on and SITE_CONCIERGE_SECRET to exist at all, plus the owner switch in the AI assistants panel. PILOT (decided Dec 12): included in paid plans only (spark, starter, builder, pro), never the free plan; default 50 replies a day per site, ceiling 200; prompt caching on; a per-site tally of replies and tokens (approximate) in the panel, and the money cost is in the existing usage log under the label site-concierge. Credits and prices untouched. Next decision, after 2 to 3 weeks of real numbers: whether to add reply packs.
- Widget on wyberai.com/app/{slug} only; custom domains, email channel (6a) and the owner-side approvals (item 10) not built.

## 3. Work items

Size key: S = 1 to 3 days, M = 4 to 8, L = 9 to 15, XL = 16+.

### Phase 1: agent-ready by default (every new site)
| # | Item | What it is | Size | Days | Depends on |
|---|------|-----------|------|------|-----------|
| 1 | Action manifest | Each generated app lists its real actions (check availability, book, quote, enquire, order) with typed inputs, derived from the app's forms and data, not hand-written | M | 6 | none |
| 2 | Agent endpoint | Publish the manifest as a standard tool endpoint (MCP-style) plus a WebMCP page registration behind one internal interface so the protocol can change | M | 7 | 1 |
| 3 | Machine-readable facts | Generate structured data for services, prices, hours, policies and FAQs from the business's own data; keep in step on every edit; add `llms.txt` as a cheap extra | S | 3 | 1 |
| 4 | Agent-readiness score | Editor panel scoring a site (tools exposed, structured data, speed, blocked paths) with one-click fixes | M | 6 | 1 to 3 |
| 5 | Agent test bench | Run a scripted outside assistant against the site: find a service, book, pay in test mode; show pass or fail with the steps. Runs before launch | L | 10 | 2 |

Phase 1 total about 32 days. Ship 1 to 3 first (16 days); they alone make new sites discoverable and callable.

### Phase 2: the site acts as an agent
| # | Item | What it is | Size | Days | Depends on |
|---|------|-----------|------|------|-----------|
| 6 | Concierge core | One channel-agnostic agent that knows the business, answers, quotes, books, hands over to a human; first channel is the chat on the site itself | L | 12 | 1, 2 |
| 6a | Email channel (focal) | The owner's sign-up email is the default home for everything: approvals, daily summary, replies to customers, enquiries. Owner can change the address, add more recipients, and set what arrives where; changes are verified. Customer threads kept, owner copied | M | 8 | 6 |
| 6b | WhatsApp channel (later, optional) | Same concierge over WhatsApp (business API, templates, consent and opt-out) | M | 8 | 6a |
| 6c | Voice channel (later, optional) | Phone and voice-note conversations, with a clear hand-over to a person | L | 12 | 6a, 10, 13 |
| 7 | Rules and negotiation | Owner sets floors, discounts, hours and limits; agent accepts inside them and escalates the rest | M | 8 | 6 |
| 8 | Follow-up agent | Abandoned bookings, quote reminders, review requests, re-orders, over email and WhatsApp | L | 10 | 6 |
| 9 | Per-visitor adaptation | Page rearranges content for who is asking inside brand guardrails (opt-in, off by default) | L | 12 | 6 |

Phase 2 total about 50 days with email only; WhatsApp and voice are optional later work and add 20 more.

### Phase 3: trust and money
| # | Item | What it is | Size | Days | Depends on |
|---|------|-----------|------|------|-----------|
| 10 | Permissions and audit trail | Per-agent allowed actions, spend and message limits, a plain-language log, undo where possible | M | 8 | 6 |
| 11 | Agent-ready checkout | One internal checkout interface for customers paying our users; adapters for the payment protocols as they settle. Does not touch our own credits or pricing | XL | 18 | 2, 10 |
| 12 | Verified business identity | Checks that the business is real (domain, phone, registration) and publishes a verifiable badge assistants can read | L | 10 | 3 |
| 13 | Abuse defence | Rate limits, bot rules the owner understands, protection against pages hijacking visiting agents, and against visitors hijacking ours | L | 10 | 2, 6 |
| 14 | Agent traffic analytics | Which assistants visit, what they ask for, what they book, where they fail; weekly briefing line | M | 7 | 2 |

Phase 3 total about 53 days.

## 4. Totals and order
- Phase 1 about 32 days, Phase 2 about 50 (email only), Phase 3 about 53: about 135 days for everything except WhatsApp and voice, roughly 6 months at one engineer.
- Release 1 (about 33 days): items 1, 3, 2, then the test bench (5), so every new site is callable and provably works before launch.
- Release 2 (about 28 more): concierge core with site chat (6), permissions and audit (10), then the email channel (6a). Email is the focal channel: the owner already has an address from sign-up, so approvals, summaries and customer replies need no new setup.
- Then 4, 14, 7, 8, 13, 12, and 9 (per-visitor adaptation, opt-in and off by default). Hold 11 (checkout adapters) until standards settle and real owners ask.
- WhatsApp (6b) and voice (6c) stay available as later options once real owners ask; they need 10 and 13 first.
- Test bench before concierge, as decided; it also becomes the way we check each new channel.

## 5. Risks and what we will not claim
- Standards move. Mitigation: one internal interface (items 2 and 11); adapters are small and replaceable.
- Agents acting wrongly cost owners money and trust. Mitigation: item 10 before any "act alone" mode; start every agent in "ask me first".
- Prompt injection from pages and visitors. Item 13 is a launch gate for 6 to 8, not a follow-up.
- Cost per agent call. Two approved models only; a per-agent cost line in the activity feed; any change touching credits needs the founder's separate decision (credit policy is frozen).
- We cannot yet show that assistants send buyers to small-business sites in volume. Claim "ready and tested", not "more customers", until analytics (item 14) shows real visits.
- Traffic figures above are vendor-reported and not comparable.

## 6. Founder decisions (Dec 12)
1. Channels: email is the focal channel (the owner already has one from sign-up). The owner can change the address, add recipients, or later switch on WhatsApp or voice. Concierge core stays channel-agnostic so adding them later is an adapter, not a rewrite.
2. The test bench comes before the concierge.
3. First customers: solo owners and founders; agencies and developers come after. Agency features (client handover, white-label agents, multi-site rules) are out of scope until then.
4. Per-visitor adaptation is wanted: built as opt-in, off by default, with brand guardrails the owner sets.

Still open (only if WhatsApp or voice are started later): WhatsApp needs a business-API route and message-template approval, and voice needs a telephony provider. Not researched yet.
Open for email: a sending and receiving route per site (a platform address, or the owner's own domain), and a rule that customer replies are marked as sent by the business's assistant where the owner chooses. To decide before 6a starts.

## 7. Verification standard
Each item ships only with: a test for the behaviour, a real-browser or real-call check, and a note of what was not checked. Item 5 turns that standard into a product feature.

Sources: Optimizely, Semrush and The New Stack on WebMCP; Mintlify, TechRadar and Ahrefs on traffic and `llms.txt`; Airwallex and BigCommerce on agent payment protocols.

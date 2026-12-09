# Developer mode on real projects (9 December)

Until now the actions were tested on apps our own generator makes and on planted flaws. This ran every offline action on ten real projects from this machine (Next.js, Vite, Expo; Supabase, Stripe, Razorpay, Dodo) and checked the findings against the code.

## How to run it again
```powershell
$env:DEVMODE_PROJECTS = "C:/path/one;C:/path/two"
$env:DEVMODE_OUT = "C:/path/to/output"
npx vitest run src/lib/dev-actions/real-world.local.test.ts
```
It only reads the folders. It writes one JSON file per project, so a person can open each finding next to the code.

## What it showed
- **No action crashed** on any of the ten projects.
- Findings on the first run: **76 critical, 130 high**. After checking them against the code, eight kinds of false alarm accounted for a large share, and they are fixed (each has a test in `real-world-regressions.test.ts`). Now: **46 critical, 85 high**.

| False alarm | Why it was wrong | Fix |
|---|---|---|
| "Policy lets everyone in" on tables whose later migrations had locked them down (22 on one project) | Each migration file was read on its own; drops and replacements were ignored | Migrations are replayed in order, statement by statement |
| The same warning for `to service_role using (true)` | That role skips row-level security anyway | Policies limited to the service role are not holes |
| "Uses the all-access key without checking who is calling" on cron routes, admin routes and wrapped routes (about 40) | The check only knew a short list of sign-in calls | It now knows secret headers, cron secrets, `requireAdmin`-style guards and `withAuth` wrappers |
| "Private-looking page has no guard" on 23 admin pages | The project guards `/admin` in its middleware | A page guarded by the project's middleware or by a layout above it is not flagged |
| "Slack token in the project" | An all-x placeholder in a form hint | Stand-ins (runs of x, "your", "example") are not keys |
| "Database connection string" in CI files, scripts and tests | They point at localhost, a container or an example domain | Local, container, example-domain and obviously fake-password strings are not credentials |
| "No small-screen rules" on a phone app | Media queries do not exist in React Native | Phone apps are not judged by web page rules |
| "Table blocks everyone" (medium) on tables only the server uses | Security on with no policy is the right way to keep a table server-only | Low, with that said, when the project uses the server key |

## What is still flagged, and is right
- Real keys in local `.env` files (the check sees whatever files the project holds).
- Routes that act on a user id sent in the request with no proof of who is asking (a documented trade-off in one project).
- A checkout form with a "Card number" box prefilled with a test card that goes nowhere.
- Tables with security off, buttons that do nothing, inputs with no label.

## What this does not tell us
- It measured false alarms by checking findings against the code. It did **not** measure what Developer mode misses on real code; the planted-flaw tests are the only measure of that.
- All ten projects are ours, written with the same tools. Code from other teams may differ.
- The AI actions (tests, launch kit, release notes, sample data) and the live-address actions (attack, traffic, real browser) were not run here.

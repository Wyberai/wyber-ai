# Ready-made apps: what was built, and what was not

Branch `feat/app-store`, worktree `.claude/worktrees/app-store`. Nothing committed, pushed or deployed. No database changed.

## Test results (all on this PC)
| Check | Result |
|---|---|
| Every preview, desktop and phone width | 400 of 400 |
| Main job of each app, start to finish | 400 of 400 |
| Every download folder with its server | 400 of 400 |
| Store's charging rules (unit tests) | 7 of 7 |

"Build on this" and "Use this" both refuse a signed-out visitor.

## Built
- 400 apps: 100 SaaS, 100 web apps, 100 mobile, 100 websites.
- Store: `/gallery/apps` and `/gallery/apps/<name>`, linked from the current gallery.
- "Build on this" and "Use this", 100 credits each (`APP_STORE_PRICE` in `src/lib/app-store/purchase.ts`).
- Download folder with its own server: owner account, database, API, webhooks, MCP.

## Be clear about what these are
- **Four engines, not 400 codebases.** Each app is one engine plus its own name, data, fields, steps and design. Apps of one type behave alike.
- **Designs:** no two share the same combination of layout, type, colour, shape, motion and artwork (the build refuses it). Some still look like relatives.
- **Sample data is invented.** Website prices are random numbers in a range and must be set by whoever uses the site.
- Artwork is drawn in code. There are no photographs.

## Not there
- Team members with their own logins. There is one owner account. The "View as" switch in SaaS apps only previews roles.
- Real payments, email or messaging.
- Store-ready Android or iPhone builds. Mobile apps install from the browser after hosting.
- Websites have no editing screen: the owner edits `spec.json`.
- Downloads have not been tried on a Mac, on a real phone, or on a public host.
- The paid buttons have not been run against the real database. Their rules are unit-tested only.
- "Build on this" has not been opened in the real editor.

## Before going live
1. Run `supabase/migrations/20261222000000_app_store_purchases.sql` in Supabase.
2. On a preview deployment, signed in, buy one of each button and open the project and the zip.
3. The host is Linux, so set `APP_STORE_NODE_EXE` to a Windows `node.exe`, or downloads will ask buyers to install Node.
4. Decide whether the preview screenshots and bundles (`public/app-previews`, about 20 MB) are committed or built on deploy.
5. A determined person can copy a running preview from the browser. The readable source is only given after payment.

## Commands
```
node scripts/app-store/build.mjs         # rebuild all from scripts/app-store/specs
node scripts/app-store/test.mjs          # every preview, desktop and phone
node scripts/app-store/test-flows.mjs    # the main task of every app
node scripts/app-store/test-download.mjs # every downloaded folder and its server
```

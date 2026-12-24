# Fable Street Bookbinding

Your pages, sewn and covered: a hand bindery website with quotes, approvals and a bench queue. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3360 and create the owner account. The website is at `/`; the bindery signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Project described and quoted with a sample.
- Lettering confirmed before approval.
- Ready dates from the bench queue.
- Messages and staged payment.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, file uploads or postage labels. Put it behind HTTPS before using it on the internet.

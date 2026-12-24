# Clubhouse Ledger

Subscriptions, match fees and the bar tab in one account. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3094 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Season subscriptions raised once; bar tab with a limit.
- Members answer availability; fees charged to who played.
- A ledger where mistakes are reversed, never edited.
- Balances, reminders and a page for each member.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, VAT or statutory accounts, licensing records for the bar. Put it behind HTTPS before using it on the internet.

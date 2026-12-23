# Tiffin Route

Home food on a monthly plan. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3155 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Plans with places, paid in meals.
- Pause days before the cut-off without losing them.
- Cook count and an ordered delivery route.
- Tins tracked back; low-balance reminder.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, maps, food hygiene registration. Put it behind HTTPS before using it on the internet.

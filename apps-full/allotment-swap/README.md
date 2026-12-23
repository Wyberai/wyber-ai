# Allotment Swap

Surplus veg to neighbours. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3296 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Neighbours offer and claim by link.
- Secretary approves who joins.
- Offers expire when veg would.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Payments, messaging or food safety checks; no app store packages. Put it behind HTTPS before using it on the internet.

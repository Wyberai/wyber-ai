# Fridgefirst

Eat it before it turns. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3263 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Soonest use-by first; freeze to reset.
- Shopping list from what ran out.
- What gets binned and its cost.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Barcode scanning or food safety advice; no app store packages. Put it behind HTTPS before using it on the internet.

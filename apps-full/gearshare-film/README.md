# Gearshare Film

Production kit from people nearby. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3179 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Listings with day rates and weekly pricing.
- ID check before anyone can hire.
- Owner accepts; condition noted out and in.
- Late days, claims and service fees.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, insurance, automatic identity verification. Put it behind HTTPS before using it on the internet.

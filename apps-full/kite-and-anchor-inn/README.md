# Kite and Anchor Inn

Six rooms above a proper pub: an inn website with real room availability, confirmations and a desk. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3339 and create the owner account. The website is at `/`; the innkeeper signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Availability by room and night.
- Winter midweek, dog and Sunday pricing.
- Confirm, check in, take payment, check out.
- Room chart and breakfast list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or listing on booking sites. Put it behind HTTPS before using it on the internet.

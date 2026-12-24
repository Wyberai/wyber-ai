# Cabcard

Fares and tips at day's end. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3235 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Fares by cash, card or account; disputes.
- Cash up against what the pouch should hold.
- Net and hourly earnings, export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A taximeter, card payments, tax advice, app store packages. Put it behind HTTPS before using it on the internet.

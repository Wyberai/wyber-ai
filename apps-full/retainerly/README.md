# Retainerly

Retainer tracking for agencies and consultants. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3013 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Monthly hours per client with capped, one-month rollover.
- Burn warnings while there is still time to act.
- Month-end billing with extra hours, locking that month's time.
- A private usage page each client can open.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sending invoices, taking payment, timers, accounting export. Put it behind HTTPS before using it on the internet.

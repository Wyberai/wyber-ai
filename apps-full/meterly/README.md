# Meterly

Sub-metering and billing for a building or estate. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3021 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Readings from staff or account holders, checked against past use.
- Tiered tariffs with standing charges.
- One click raises bills; billed readings are locked.
- Payments, overdue tracking and a page for each account holder.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Smart-meter feeds, taking card payments, sending email, tax rules. Put it behind HTTPS before using it on the internet.

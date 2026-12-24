# Pledgebook

Fundraising campaigns, pledges and receipts for a small charity. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3024 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public campaign page with a filling jar and supporter wall.
- One-off and monthly pledges, with overdue ones flagged.
- Numbered receipts that can be voided but never removed.
- Donor history, lapsed donors, CSV export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking card payments, tax-relief claims, sending email. Put it behind HTTPS before using it on the internet.

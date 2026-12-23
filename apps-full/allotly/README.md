# Allotly

Plots, waiting list and rent for an allotment site. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3082 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Plot map showing vacant, offered, tended and neglected.
- Online waiting list offered strictly in order, with offers that lapse.
- Yearly rent raised once per tenant and marked paid.
- A plot can only be taken back after a warning period.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Tenancy agreements or legal advice, taking payments, sending email. Put it behind HTTPS before using it on the internet.

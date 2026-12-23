# Desk Lunch

Office lunch orders in one basket. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3135 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- A link per office; each person picks their own.
- Cut-off time and a company allowance per head.
- One kitchen order with dish totals and name labels.
- Monthly statement per office, as a download.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, courier tracking, invoicing. Put it behind HTTPS before using it on the internet.

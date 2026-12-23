# Ledgerleaf

Expense claims for a small company. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3007 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Claims with receipt photos and mileage worked out from your rate.
- Limits and receipt rules per category; flags for breaches and possible duplicates.
- Nobody approves their own claim. Payment runs with a bank file per person.
- Monthly budgets, spend by person, CSV export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Reading receipts automatically, moving money, accounting software export. Put it behind HTTPS before using it on the internet.

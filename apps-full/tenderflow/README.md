# Tenderflow

Decide, write, price and win bids. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3052 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- A go or no-go score; a poor fit needs a written reason.
- Questions with word limits, owners, weighting and approval.
- Priced lines with a margin floor that blocks submission.
- Reusable answer library and win rate.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Reading tender documents for you, exporting a formatted submission, AI writing. Put it behind HTTPS before using it on the internet.

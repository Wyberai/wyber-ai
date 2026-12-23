# Seedround

Investor pipeline, updates and data room for a raise. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3040 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Pipeline where every live conversation has a next step and date.
- Committed against target, and dilution at your valuation.
- Monthly updates to the list, with a way to stop them.
- A private data room per investor, showing what they opened.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sending email, hosting the files (documents are links), legal documents or cap table management. Put it behind HTTPS before using it on the internet.

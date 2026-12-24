# Greyfield Accountants

Books done before the deadline panic: an accountancy website with a client portal and filing dates. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3315 and create the owner account. The website is at `/`; the office signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Free call booking and fixed monthly fees.
- Filing dates that roll forward.
- Records checklist the client ticks.
- A simple set-aside guide.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Tax calculation or filing with any authority. Put it behind HTTPS before using it on the internet.

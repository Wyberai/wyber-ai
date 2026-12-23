# Harvest Hours

Pickers clock their rows. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3253 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Clock on, rows picked, tipped and weighed.
- Piece pay topped up to the minimum.
- Week pay sheet export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Payroll, tax or scale hardware; no app store packages. Put it behind HTTPS before using it on the internet.

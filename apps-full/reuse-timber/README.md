# Reuse Timber

Salvaged boards with a history. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3192 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Stacks with origin, size, nails and treatment.
- Cut list matched to boards with offcuts.
- Holds that lapse; counted stock.
- Collection takes boards off the yard.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, delivery booking, structural grading. Put it behind HTTPS before using it on the internet.

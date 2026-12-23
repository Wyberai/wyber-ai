# Charity Chest

Second-hand finds that fund care. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3145 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Donors see what their things raised.
- Coloured week tags, holds that lapse, stock rotation.
- Takings, extra gifts and declared-donor totals.
- What the month's sales have paid for.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or filing tax reclaims. Put it behind HTTPS before using it on the internet.

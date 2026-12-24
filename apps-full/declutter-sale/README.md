# Declutter Sale

List it in thirty seconds. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3247 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Photo, name and price make a listing.
- Stall page with offers; a private floor.
- Accept one, the rest are told.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, posting, app store packages. Put it behind HTTPS before using it on the internet.

# Ironside Removals

Your sofa, unscratched: a removals website with instant fixed quotes and condition lists. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3317 and create the owner account. The website is at `/`; the yard signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Price from what you actually have.
- Vans and crew sized to the volume.
- Condition lists signed at both ends.
- No day oversold.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Insurance, payments or road distance lookup. Put it behind HTTPS before using it on the internet.

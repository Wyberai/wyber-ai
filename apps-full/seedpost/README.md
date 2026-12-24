# Seedpost

Seeds matched to your window. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3165 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Matches varieties to month, light and pot depth.
- Lots with germination tests; poor or old stock held.
- Oldest good lot sent first.
- Back-in-stock emails; posting list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, seed-marketing or plant health certification. Put it behind HTTPS before using it on the internet.

# Outfit Rota

Wear what you own. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3266 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Pieces with photos; outfits from them.
- Fills the week without repeats.
- Washing and neglected clothes tracked.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Automatic styling or weather feeds; no app store packages. Put it behind HTTPS before using it on the internet.

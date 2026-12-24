# Allergy Aware

Safe plates when eating out. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3250 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Allergens per person; verdicts for who is coming.
- May-contain and out-of-date answers flagged.
- A card to show the kitchen.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Restaurant menus or a guarantee of safety; no app store packages. Put it behind HTTPS before using it on the internet.

# Winecellar Pocket

What to open tonight. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3242 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Ready or resting from each window.
- Picks to suit the meal, urgent first.
- Counts, tasting notes and export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Label scanning, price feeds, app store packages. Put it behind HTTPS before using it on the internet.

# Thread and Tide

Small clothing runs in natural fibres. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3117 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Stock by size; final runs without returns.
- Pre-orders that only go ahead at their minimum.
- Made garments fill waiting orders first.
- Returns inside the window, and which sizes come back.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, courier labels, photographs (garments show as cloth colours). Put it behind HTTPS before using it on the internet.

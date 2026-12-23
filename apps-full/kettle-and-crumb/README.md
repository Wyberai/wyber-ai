# Kettle and Crumb

Tomorrow's loaves, reserved today. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3102 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Reservations against the day's batch with an evening cut-off.
- Collect by short code; counter sales cannot eat reserved bread.
- Left-overs recorded, next batch suggested from past weeks.
- Printable bake sheet.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, delivery, recipe costing. Put it behind HTTPS before using it on the internet.

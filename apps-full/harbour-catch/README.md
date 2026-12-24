# Harbour Catch

Sell the morning's catch, traced to its boat. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3120 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Landings by boat, method and ground, with a lot number.
- Reserve by weight; the price follows the counter scales.
- No-shows go back on sale; old fish is binned and counted.
- Every parcel shows its boat; waste and takings per boat.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, a scales integration, delivery. Put it behind HTTPS before using it on the internet.

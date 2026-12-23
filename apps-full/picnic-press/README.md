# Picnic Press

Hampers packed this morning. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3162 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Availability worked out from ingredients.
- Same-day cut-off and pre-orders; seasonal dates.
- Short deliveries flagged against orders.
- Packing list by collection time, allergens shown.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, delivery, food labelling compliance. Put it behind HTTPS before using it on the internet.

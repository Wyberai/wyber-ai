# Bakeplan

Tomorrow's bake, worked out from orders. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3088 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Online order-ahead with a daily cut-off and allergens shown.
- Bake sheet with quantities and ingredient weights scaled from recipes.
- Batches tracked mixing, proving and baked, with short bakes flagged.
- Collection and payment marked at the counter.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, stock control, food labelling compliance. Put it behind HTTPS before using it on the internet.

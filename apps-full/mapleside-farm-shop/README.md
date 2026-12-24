# Mapleside Farm Shop

Meat and dairy with a name on it. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3174 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Batches name the animal, herd and farm.
- Collection only between ready and use-by.
- Priced by the weight actually packed.
- Recalls pull stock and tell buyers.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, scales integration, food-safety certification. Put it behind HTTPS before using it on the internet.

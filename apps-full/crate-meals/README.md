# Crate Meals

Recipe kits you cook in fifteen. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3149 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Weekly menu; subscribers choose before a cut-off.
- Diet and avoid lists respected, defaults included.
- Locked boxes, pack list and an exact shopping list.
- Recipes with amounts for their household.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, couriers, food-labelling compliance. Put it behind HTTPS before using it on the internet.

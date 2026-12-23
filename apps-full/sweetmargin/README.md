# Sweetmargin

Made-to-order cakes with the margin on each. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3118 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Notice periods and a daily baking capacity.
- Price by servings; a deposit holds the date or it lapses.
- Order diary with allergies and words for the cake.
- Margin per cake from ingredients and your hours.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, ingredient stock. Put it behind HTTPS before using it on the internet.

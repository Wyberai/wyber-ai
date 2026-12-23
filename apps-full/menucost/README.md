# Menucost

Recipe costing and allergens for a kitchen. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3041 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Costs each portion from pack prices, allowing for trimming and waste.
- Sub-recipes whose cost and allergens carry through.
- Margin after tax, a price that would hit your target, and a warning when a supplier rise breaks it.
- A public allergen sheet for dishes on the menu.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Supplier ordering or invoices, stock counting, till link. Check allergens against supplier labels. Put it behind HTTPS before using it on the internet.

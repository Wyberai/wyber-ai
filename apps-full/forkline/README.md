# Forkline

Order ahead and collect from your kitchen. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3100 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Menu with allergens, daily portions and automatic sold out.
- Pickup slots that respect cooking time and kitchen capacity.
- A kitchen board and an order page the customer watches.
- Today's takings and dishes sold.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, delivery, till or printer connections. Put it behind HTTPS before using it on the internet.

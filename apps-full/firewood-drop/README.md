# Firewood Drop

Seasoned logs, stacked for you. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3159 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Batches with moisture readings; wet wood cannot be sold.
- Delivery days by area with truck capacity.
- Stacking option and where to leave it.
- Signed-off drops and payments.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, route maps, any fuel-supplier certification. Put it behind HTTPS before using it on the internet.

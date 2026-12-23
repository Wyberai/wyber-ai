# Scrubclub

Laundry collected from your door. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3126 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Collection rounds with a bag limit.
- Priced by item and kilo; pieces counted in and out.
- Bags tracked stage by stage, with a customer link.
- Driver route in street order; unpaid list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, route optimisation. Put it behind HTTPS before using it on the internet.

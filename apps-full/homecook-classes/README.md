# Homecook Classes

Cook beside someone who knows. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3178 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Seat limits and a minimum to run.
- Waiting list offered seats in turn.
- Gift vouchers, spent and restored.
- Allergies gathered; call-offs refund.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, food hygiene registration. Put it behind HTTPS before using it on the internet.

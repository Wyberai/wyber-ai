# Fitplan Studio

Programmes your clients follow and log. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3078 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Health screen before any programme; flags need recorded clearance.
- Programmes by day, started when ready.
- Clients log weights and effort from their own link.
- Adherence and best lifts for every client.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Medical advice or a validated screening instrument, payments, wearable sync. Put it behind HTTPS before using it on the internet.

# Charge Spot

Reserve a charger on your route. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3182 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Slots by road and plug, no double booking.
- Start with a code; unused slots lapse.
- Energy checked against charger power; overstay fee.
- Fault reports cancel and tell drivers; host earnings.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Talking to charger hardware, card payments, maps. Put it behind HTTPS before using it on the internet.

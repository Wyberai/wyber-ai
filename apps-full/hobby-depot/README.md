# Hobby Depot

Kits for a rainy weekend. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3168 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Kit finder by age, hours and skill.
- Back orders filled in turn on delivery.
- Retired kits sell through and stop.
- Free spares for missing parts; packing list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, courier labels. Put it behind HTTPS before using it on the internet.

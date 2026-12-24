# Veg Ladder

The week's harvest in one box. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3127 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Box sizes with limited places and a waiting list.
- Growers list the harvest; boxes avoid what each home will not eat.
- Skip before the cut-off, change collection point, leave.
- Packing list by collection point.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or recurring billing. Put it behind HTTPS before using it on the internet.

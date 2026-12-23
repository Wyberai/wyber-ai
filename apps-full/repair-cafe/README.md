# Repair Cafe

Bring it broken, leave it working. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3196 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Half hour slots matched to skills.
- Waiting list that fills freed times.
- Rota changes keep visitors informed.
- Outcomes, kilos saved and success rate.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Electrical safety certification. Put it behind HTTPS before using it on the internet.

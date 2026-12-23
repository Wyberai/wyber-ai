# Bikeyard

Tuned second-hand bikes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3144 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Frame numbers checked against your stolen list.
- Six-point stand checklist before sale or ride.
- Test rides without clashes.
- Receipt with frame number and a free first service.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, a national stolen-bike register lookup: you add entries yourself. Put it behind HTTPS before using it on the internet.

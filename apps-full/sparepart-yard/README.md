# Sparepart Yard

The exact part, checked in stock. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3132 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Find by vehicle and year or part number, old numbers included.
- Stock by bin that cannot go negative; every change has a reason.
- Holds and counter sales with pick locations.
- Reorder list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, supplier ordering, a vehicle registry lookup. Put it behind HTTPS before using it on the internet.

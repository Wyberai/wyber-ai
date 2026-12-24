# Seatplan

Desk booking on a floor plan. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3057 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Book a desk on a floor plan, one each a day, with team neighbourhoods.
- Check in by a time or the desk is released.
- Usage and no-show report.
- Edit the floor plan; removing a desk cancels its bookings.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Room booking, calendar sync, badge or sensor integration. Put it behind HTTPS before using it on the internet.

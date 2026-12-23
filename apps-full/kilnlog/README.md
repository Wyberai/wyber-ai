# Kilnlog

Firings, shelf space and billing for a shared kiln. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3061 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Firing programmes as ramps and holds, drawn against logged temperatures.
- Members' pieces booked onto shelves and priced by size.
- The kiln cannot be marked opened until a cool reading is logged.
- What each member owes, and their own page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Kiln controller or sensor connection, safety interlock, taking payments. Put it behind HTTPS before using it on the internet.

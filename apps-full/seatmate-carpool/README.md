# Seatmate Carpool

Share the drive to work. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3195 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Regular runs with seats counted per weekday.
- Driver accepts; contacts shown only then.
- Days off told to the other side.
- Monthly fuel shares; work email limit.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Payments, maps, insurance advice. Put it behind HTTPS before using it on the internet.

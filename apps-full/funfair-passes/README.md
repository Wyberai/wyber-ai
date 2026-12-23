# Funfair Passes

Skip the ticket window. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3154 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Dated passes with daily caps.
- Signed codes; one pass gets in once.
- Ride credits, height limits, closed rides.
- Cancel unused passes before the day.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, QR scanning hardware. Codes are typed. Put it behind HTTPS before using it on the internet.

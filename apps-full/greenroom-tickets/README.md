# Greenroom Tickets

Community theatre, best seats first. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3181 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Seat map with price bands; best seats together.
- Unpaid reservations released automatically.
- Exchange to another night.
- Door check-in once per booking.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, printed or scanned ticket barcodes. Put it behind HTTPS before using it on the internet.

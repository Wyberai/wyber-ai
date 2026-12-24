# Cardigan Club

Hand knits made to order. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3180 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Order book opens and closes with knitter hours.
- Yarn reserved by colour and weight.
- Measurements, deposit, progress and balance.
- Knitters update from their own page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, courier booking. Put it behind HTTPS before using it on the internet.

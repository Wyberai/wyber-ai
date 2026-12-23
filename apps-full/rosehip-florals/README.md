# Rosehip Florals

Seasonal stems, never wrapped in plastic: a florist's website with orders, a daily bench limit and a delivery list. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3316 and create the owner account. The website is at `/`; the studio signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Arrangements offered only in season.
- Daily bench limit and notice periods.
- Weekly orders with skips.
- Delivery list in postcode order.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or route planning. Put it behind HTTPS before using it on the internet.

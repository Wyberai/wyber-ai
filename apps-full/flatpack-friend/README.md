# Flatpack Friend

Assembly booked for delivery day. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3170 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Priced and timed from an item list.
- Only offers times a skilled crew is free.
- Delivery delays move at no charge.
- Fitter pages; missing parts open a return.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, retailer delivery feeds, route mapping. Put it behind HTTPS before using it on the internet.

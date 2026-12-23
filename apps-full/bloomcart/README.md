# Bloomcart

A florist's shop and delivery desk. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3103 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Bouquets built from stems in stock, so you cannot sell what you cannot make.
- Delivery day and window with limits and a same-day cut-off.
- Make-up, send out, delivered or failed with a note.
- Card messages and an order page for the buyer.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, route planning, supplier ordering. Put it behind HTTPS before using it on the internet.

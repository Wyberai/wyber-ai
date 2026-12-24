# Washcycle

Tickets, machines and collection for a laundry. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3036 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Tickets priced by the kilo and by the item, with a same-day surcharge.
- Washers and dryers with capacity and cycle time, shown spinning.
- Shelf location, and nothing handed back until paid.
- Customer progress page and a daily till.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card terminal or receipt printer link, sending text messages, delivery rounds. Put it behind HTTPS before using it on the internet.

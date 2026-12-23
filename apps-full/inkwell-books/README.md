# Inkwell Books

A bookshop that remembers what you like. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3110 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Shelf stock with signed copies and ISBN check.
- Set aside or special order, from distributor to collection.
- Each reader's history and suggested next books.
- Till sales and takings for the day.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, distributor ordering links, barcode scanner setup. Put it behind HTTPS before using it on the internet.

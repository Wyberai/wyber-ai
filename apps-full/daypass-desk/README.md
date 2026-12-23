# Daypass Desk

A quiet desk for one day. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3173 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Numbered desks with features; no double booking.
- Day-pass bundles spent and returned.
- Unpaid no-shows released after the hold time.
- Front-desk floor view and takings.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, door access, VAT invoices. Put it behind HTTPS before using it on the internet.

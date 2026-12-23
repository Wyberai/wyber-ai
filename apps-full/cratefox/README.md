# Cratefox

A small pantry shop that ships once a week. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3101 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Shop with live stock, delivery fee and free threshold.
- Orders reserved for the next dispatch before the cut-off.
- Packing list, payment and tracking per order.
- Back-in-stock requests answered when you restock.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, courier labels, sending email. Put it behind HTTPS before using it on the internet.

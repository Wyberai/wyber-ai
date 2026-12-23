# Shipmate

Picking, packing and dispatch for a small online shop. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3043 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Stock reserved when an order arrives, with low-stock warnings.
- Pick list in shelf order; scan each item into the box.
- Offers only carriers that take the weight; tracking page for the buyer.
- Returns that restock only what can be sold again.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Shop platform or carrier integrations, printed postage labels, sending email. Put it behind HTTPS before using it on the internet.

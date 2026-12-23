# Gelato Run

Scoops delivered still frozen. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3131 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Batches with use-by dates; oldest goes out first.
- Timed van runs with a tub limit and area fees.
- Allergens on every flavour; seasonal ones.
- Loading and delivery list; cancel returns stock.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, live van tracking. Put it behind HTTPS before using it on the internet.

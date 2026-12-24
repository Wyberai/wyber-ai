# Tallow and Wick

Candles poured in small batches: a candle shop website with a basket, pour list and stock. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3350 and create the owner account. The website is at `/`; the workshop signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Basket with refills and free postage over forty.
- Pour list from paid orders.
- Wax and oil stock that stops a short pour.
- Posting within a week.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or courier labels. Put it behind HTTPS before using it on the internet.

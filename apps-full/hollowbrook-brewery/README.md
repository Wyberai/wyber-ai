# Hollowbrook Brewery

Small tanks, short journeys: a brewery website with tastings, collection orders and a cellar book. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3324 and create the owner account. The website is at `/`; brewers sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Tank by tank brew log with strength.
- Only packaged beer goes on sale.
- Collect-from-brewery orders.
- Friday to Sunday tasting seats.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, duty returns or age verification beyond a declaration. Put it behind HTTPS before using it on the internet.

# Caldera Coffee Roasters

Roasted on Monday, with you by Friday: a roastery website with coffee supplies and a roast sheet. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3334 and create the owner account. The website is at `/`; the roaster signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Weekly, fortnightly or monthly supply.
- Skip, pause or stop any time.
- Monday roast sheet against green stock.
- Parcels, posting and payment record.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or courier booking. Put it behind HTTPS before using it on the internet.

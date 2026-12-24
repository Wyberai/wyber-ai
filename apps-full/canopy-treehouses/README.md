# Canopy Treehouses

Sleep where the owls are: a treehouse stay website with rates, baskets and door codes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3364 and create the owner account. The website is at `/`; the lodge signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Seasonal and weekend rates.
- Stepped refunds on cancelling.
- Door code on the day, once paid.
- Baskets, cleaning round and closures.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, electronic locks or booking site sync. Put it behind HTTPS before using it on the internet.

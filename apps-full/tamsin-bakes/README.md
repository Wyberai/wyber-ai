# Tamsin Bakes

Cakes that taste as good as they look: a home bakery website with quotes and a weekly limit. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3331 and create the owner account. The website is at `/`; the baker signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Allergens and notice shown before ordering.
- Price the customer accepts.
- Deposit and balance record.
- Eight orders a week.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or food safety paperwork. Put it behind HTTPS before using it on the internet.

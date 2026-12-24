# Sandpiper Ice House

Scoops made this morning: an ice cream maker's website with flavours, orders and a churn sheet. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3380 and create the owner account. The website is at `/`; the kitchen signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Seasonal flavours with allergens.
- Daily churn limit.
- Collection slots.
- Morning churn sheet.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, delivery or food safety records. Put it behind HTTPS before using it on the internet.

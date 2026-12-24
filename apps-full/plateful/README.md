# Plateful

Home-cooked meals from neighbours. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3107 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Cooks apply with a food registration; you approve or pause them.
- Meals with portions, allergens and a collection window.
- The cook's address is shown only to someone with a reservation.
- Reviews after collection; poor ones flagged to you.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Payments, checking registrations with authorities, delivery. Put it behind HTTPS before using it on the internet.

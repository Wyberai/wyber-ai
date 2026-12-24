# Willow and Rye Catering

Food people ask about afterwards: a caterer's website with quotes, menus, allergens and bookings. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3377 and create the owner account. The website is at `/`; the kitchen signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Instant quote by head.
- Allergens on every dish.
- Deposit holds the date.
- Daily kitchen limit.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Food safety compliance records or card payments. Put it behind HTTPS before using it on the internet.

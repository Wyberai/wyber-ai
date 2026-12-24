# Fennel and Fig Kitchen School

Cook it once, keep it for life: a cookery school website with bench bookings, vouchers and shopping lists. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3399 and create the owner account. The website is at `/`; the kitchen signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Ten benches, never more.
- Gift vouchers.
- Shopping list per class.
- Recipe after cooking.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, or allergen management certified for food safety law. Put it behind HTTPS before using it on the internet.

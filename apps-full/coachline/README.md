# Coachline

Coach charter quotes, bookings and crewing. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3085 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Quotes priced from day rate, hours and distance, accepted online.
- Deposits and balances; no double booked coaches.
- Driver clashes and daily hours checked.
- A day sheet link for each driver.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Statutory drivers' hours or tachograph rules, route planning, taking card payments. Put it behind HTTPS before using it on the internet.

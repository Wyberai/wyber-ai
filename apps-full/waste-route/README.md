# Waste Route

Collection rounds with proof for every stop. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3079 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Weekday rounds in stop order, weekly or less often.
- A driver's phone page: weight when collected, a reason when not.
- Customers see their next date and history and ask for a return visit.
- Four week report of success, reasons and weight.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Route optimisation, GPS, waste transfer notes or licensing paperwork, billing. Put it behind HTTPS before using it on the internet.

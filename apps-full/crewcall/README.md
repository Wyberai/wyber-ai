# Crewcall

Pencil, offer and confirm freelancers without double-booking. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3054 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Jobs with roles; pencils queue in first and second order.
- Away days and confirmed bookings block clashes.
- Crew accept or decline from a private page, with the call sheet once confirmed.
- Crew cost against budget.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sending email or texts, contracts, invoicing or paying crew. Put it behind HTTPS before using it on the internet.

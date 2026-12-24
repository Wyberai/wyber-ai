# Velvet Chair Salon

Cuts that still work in three weeks: a salon website with booking, patch tests and aftercare. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3342 and create the owner account. The website is at `/`; the salon signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Times that include the consultation.
- Prices by stylist grade, no double booking.
- Patch test required before colour.
- Aftercare and colour formula per visit.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or deposits. Put it behind HTTPS before using it on the internet.

# Heron Point Marina

A berth with someone watching: a marina website with berth offers, crane bookings and a watch log. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3355 and create the owner account. The website is at `/`; the harbour office signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Berths matched to length and draught.
- Offers that lapse after a week.
- No arrival without insurance.
- Crane diary and night watch log.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or tide predictions. Put it behind HTTPS before using it on the internet.

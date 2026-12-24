# Oakhurst Kitchens

Cabinets built around how you cook: a joinery website with estimates, visits and a workshop diary. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3302 and create the owner account. The website is at `/`; the workshop signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public website with a live rough estimate.
- Design visits booked, two a day.
- Fixed price in three stage payments.
- One fitting at a time, chosen by the customer.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking payments or CAD drawings. Put it behind HTTPS before using it on the internet.

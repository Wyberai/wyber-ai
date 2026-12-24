# Maple Court Residences

Later living with your own front door: a retirement court website with viewings, offers and daily life. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3356 and create the owner account. The website is at `/`; the warden signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Lunch viewings and a fair waiting list.
- Monthly charge with chosen extras.
- Lunch choices that close at ten.
- Daily all well check.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
An emergency alarm system, a care record or card payments. Put it behind HTTPS before using it on the internet.

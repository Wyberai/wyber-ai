# Ashgrove Funeral Care

Unhurried help at a hard time: a funeral director's website with printed prices and family files. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3328 and create the owner account. The website is at `/`; staff sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Call-back requests, urgent ones first.
- Itemised estimate from printed prices.
- Chapel never double booked.
- Family approves wording before print.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Payments, legal registration or regulated funeral plans. Put it behind HTTPS before using it on the internet.

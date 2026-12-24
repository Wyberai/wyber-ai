# Rentadesk

Coworking members, meeting rooms and statements. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3089 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Members on plans with included room hours.
- Room timeline with no clashes; members book from their own link.
- Check in from their phone.
- Monthly statements charging only the extra hours, fixed once raised.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or recurring billing, door locks, invoicing for tax. Put it behind HTTPS before using it on the internet.

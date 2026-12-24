# Lantern Stays

Rooms with a host who answers. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3124 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Enquiries with weekend and cleaning prices.
- Offers hold the nights and lapse if not confirmed.
- Messages between guest and host; overdue enquiries flagged.
- Reply speed shown to guests; blocks and cleaning.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, channel sync with other booking sites. Put it behind HTTPS before using it on the internet.

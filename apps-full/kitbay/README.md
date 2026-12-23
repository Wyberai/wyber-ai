# Kitbay

Equipment booking and loans for a school, studio or lab. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3023 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Bookings that cannot overlap, with a longest loan per item.
- A desk box: scan a tag to hand out or take back.
- Damage on return sends the item to repair and warns later bookers.
- Late items stay unavailable and block new bookings.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Barcode printing, deposits or fines, sending email. Put it behind HTTPS before using it on the internet.

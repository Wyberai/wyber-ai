# Keywarden

Viewings and keys in hand. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3236 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Bookings with no double booking.
- Who has which key, overdue ones flagged.
- Visitor link and feedback per property.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Listings portals, calendar sync, app store packages. Put it behind HTTPS before using it on the internet.

# Roomledger

Rooms, stays and housekeeping for a small hotel. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3028 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Bookings that cannot overlap, check-in only to an inspected room.
- Housekeeping steps with supervisor inspection; arrivals marked to clean first.
- Extras, early departure and a printed folio.
- Out-of-order rooms and 14-night occupancy.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Online travel agency sync, card payments, key cards. Put it behind HTTPS before using it on the internet.

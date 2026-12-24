# Copper Fox Escape Rooms

Sixty minutes, one locked study: an escape room website with bookings, a game clock and leaderboard. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3370 and create the owner account. The website is at `/`; game masters sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Slots per room by team size.
- Game clock with two minute nudges.
- Leaderboard of real times.
- Rooms closed for repair.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or control of the room's locks. Put it behind HTTPS before using it on the internet.

# Boardgame Cafe

Reserve a table and a game. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3140 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Smallest table that fits; no double bookings.
- Each copy of a game tracked, by player count.
- A tab at the table with cover and orders.
- Missing pieces noted when the game comes back.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, a till or receipt printer. Put it behind HTTPS before using it on the internet.

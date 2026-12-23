# Reelhouse

A small cinema's programme and box office. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3104 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Screenings that cannot overlap in one room.
- Seat map booking; a seat is sold once.
- Door check-in by ticket code.
- Cancel a screening and tell ticket holders; takings by film.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, concessions, film distributor returns. Put it behind HTTPS before using it on the internet.

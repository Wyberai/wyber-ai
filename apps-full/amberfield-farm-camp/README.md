# Amberfield Farm Camp

Feed the lambs before breakfast: a farm stay website with places to sleep and a morning round. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3352 and create the owner account. The website is at `/`; the farmhouse signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Availability for tents, wagon and rooms.
- Morning round with eight places.
- Welly sizes and daily notes.
- Arrivals, payment and departures.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or listing on booking sites. Put it behind HTTPS before using it on the internet.

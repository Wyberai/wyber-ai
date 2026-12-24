# Thornbury Weddings

A barn, a lawn and one couple a weekend: a venue website with date holds and planning. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3312 and create the owner account. The website is at `/`; the coordinator signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- One wedding per weekend, held for two weeks.
- Three-part payment schedule.
- Shared run sheet for the day.
- Money still to come.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking payments or contracts. Put it behind HTTPS before using it on the internet.

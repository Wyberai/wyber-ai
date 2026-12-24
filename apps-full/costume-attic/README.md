# Costume Attic

Borrow the whole look. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3136 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Looks made of counted pieces.
- Dates that leave cleaning time between hires.
- Returns checked piece by piece; deposit worked out.
- Nothing goes out incomplete or unwashed.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or holding deposits. Put it behind HTTPS before using it on the internet.

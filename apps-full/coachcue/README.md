# Coachcue

Your plan in your pocket. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3218 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Coach writes sessions for one or many.
- Athletes start, tick parts and rate effort.
- Weekly load, big jumps and sessions kept.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Watch or GPS sync, injury advice, app store packages. Put it behind HTTPS before using it on the internet.

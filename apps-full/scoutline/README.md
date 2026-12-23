# Scoutline

Scouting reports and a shortlist. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3083 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Reports scored on the same four measures, shown as a radar.
- Compare up to three players side by side.
- A trial needs enough reports; under 18s need recorded consent.
- Full erasure of a player on request.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Video analysis, league data feeds, registration paperwork, safeguarding advice. Put it behind HTTPS before using it on the internet.

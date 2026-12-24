# Liftlog

Every set counted. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3203 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Routines, sets and warm-ups; offline sets sent later.
- Last time shown beside today.
- Personal bests and past volume.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Coaching or injury advice, wearables, app store packages. Put it behind HTTPS before using it on the internet.

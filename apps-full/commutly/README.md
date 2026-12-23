# Commutly

Leave at the right minute. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3225 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Leave-at time from your own journey times.
- Get-ready time, countdown and on-time record.
- Different days for different journeys.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Live traffic or timetables, push alarms, app store packages. Put it behind HTTPS before using it on the internet.

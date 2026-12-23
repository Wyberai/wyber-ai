# Snagit List

Walk the build, log the faults. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3237 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Numbered faults by site and room.
- Trades see and close their list from a link.
- Fixes checked on site; handover report.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Photos on snags, drawings, app store packages. Put it behind HTTPS before using it on the internet.

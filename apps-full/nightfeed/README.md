# Nightfeed

The 3 a.m. log, one thumb. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3270 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Big one-thumb buttons and a feed timer.
- Likely next feed; nappies and sleep.
- Shared by both parents, with export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Medical advice; no app store packages. Put it behind HTTPS before using it on the internet.

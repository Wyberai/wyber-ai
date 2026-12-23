# Sipwise

Water, without the nagging. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3202 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- One-tap cups; drinks logged offline are sent later.
- Pace for the time of day, weekly chart and streak.
- Each person has their own goal and cups.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Push reminders, health app sync, medical advice, app store packages. Put it behind HTTPS before using it on the internet.

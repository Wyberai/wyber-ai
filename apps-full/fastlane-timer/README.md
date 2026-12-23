# Fastlane Timer

Eating windows without fuss. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3211 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Start, schedule and end with a live countdown.
- History, streak and how often the aim was met.
- Safety note first; nothing beyond 18 hours.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Push reminders, diet or medical advice, app store packages. Put it behind HTTPS before using it on the internet.

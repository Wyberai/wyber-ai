# Catchlog

Fish, water and weather. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3244 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Catches with bait and conditions.
- Close seasons enforced per water.
- Best baits, times and biggest fish.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
GPS marks, tide or weather feeds, app store packages. Put it behind HTTPS before using it on the internet.

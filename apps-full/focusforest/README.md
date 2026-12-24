# Focusforest

One deep block at a time. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3221 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Queue blocks; one runs at a time.
- A tree for each finished block, a wither for giving up.
- Distractions, best hour, streak and daily goal.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Blocking other apps, push alerts, app store packages. Put it behind HTTPS before using it on the internet.

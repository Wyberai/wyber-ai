# Marketday Till

Sales on the stall. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3283 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Tap-to-add till with stock counts.
- Offline sales sent once when back online.
- Cash counted against expected, then banked.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking card payments; no app store packages. Put it behind HTTPS before using it on the internet.

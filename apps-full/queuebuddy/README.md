# Queuebuddy

Take a number, go for coffee. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3231 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Join by phone and watch your place.
- Waits from how fast the queue really moves.
- Call, serve, no-show, put back.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Text messages, appointment booking, app store packages. Put it behind HTTPS before using it on the internet.

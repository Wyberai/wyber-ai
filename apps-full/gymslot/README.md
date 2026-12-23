# Gymslot

Book the rack before you leave. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3271 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Own booking link per member.
- Fair daily limit; no double booking.
- No-shows released; kit closures.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Door access or membership payments; no app store packages. Put it behind HTTPS before using it on the internet.

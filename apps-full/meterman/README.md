# Meterman

Readings done street by street. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3230 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Meters in walking order with last reading.
- Odd readings must be confirmed.
- No access notes, round history and export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Billing, photo reading, smart meter links, app store packages. Put it behind HTTPS before using it on the internet.

# Parkpin

Remember where you left it. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3222 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Place, level, bay, note and position.
- Ticket countdown that turns red, extend in a tap.
- Share link and what parking cost.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Paying for parking, push reminders, app store packages. Put it behind HTTPS before using it on the internet.

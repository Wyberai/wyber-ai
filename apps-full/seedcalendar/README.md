# Seedcalendar

Sow at the right week. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3261 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Sowing weeks from your last frost.
- Successions planned for you.
- Germination and harvest dates.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Weather or frost data feeds; no app store packages. Put it behind HTTPS before using it on the internet.

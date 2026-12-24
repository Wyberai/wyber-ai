# Pillwise

The right one at the right time. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3208 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Dose times with taken, due and missed.
- Refuses a second tick; counts what is left.
- A trusted person can see times taken, not names.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Alarms or push reminders, interaction checks, medical advice, app store packages. Put it behind HTTPS before using it on the internet.

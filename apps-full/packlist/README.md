# Packlist

Never forget the charger. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3215 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Trip lists from reusable kits, quantities by nights.
- Needed, found, packed, shared between people.
- Vital things flagged the day you leave.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Push reminders, weather, app store packages. Put it behind HTTPS before using it on the internet.

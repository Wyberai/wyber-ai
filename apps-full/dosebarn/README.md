# Dosebarn

Livestock treatments recorded. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3234 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Courses that fall due, with batch and giver.
- Meat and milk withdrawal holds.
- Medicine book export for an inspector.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Veterinary advice, official movement filing, app store packages. Put it behind HTTPS before using it on the internet.

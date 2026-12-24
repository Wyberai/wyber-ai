# Ferry Crew Log

Deck checks before sailing. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3286 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Checks that fall due by the hour.
- A failed or due safety item blocks sailing.
- Defects, sailings and export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A statutory official log or safety management system; no app store packages. Put it behind HTTPS before using it on the internet.

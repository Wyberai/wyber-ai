# Stepcrew

Team step challenge. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3255 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Own link per walker to enter steps.
- Teams ranked by average, streaks.
- Shared route and full export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Phone pedometer or watch sync; no app store packages. Put it behind HTTPS before using it on the internet.

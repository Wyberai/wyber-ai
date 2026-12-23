# Meditrail

Streaks of stillness. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3264 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Timer with opening and closing bells.
- Rest days that do not break a streak.
- A four-week trail and export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Guided audio; the bell needs the screen open; no app store packages. Put it behind HTTPS before using it on the internet.

# Streakly

Small wins, kept daily. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3200 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Ticks made without a connection are sent later.
- Habits on chosen days; skips do not break a streak.
- Each person has their own habits.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Push reminders, app store packages. Put it behind HTTPS before using it on the internet.

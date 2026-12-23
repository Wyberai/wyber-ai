# Plantwater

Nothing wilts on your watch. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3213 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Each plant's own interval, longer in cool months.
- Still damp pushes it back and learns.
- A dated link for whoever minds them.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Push reminders, plant identification, app store packages. Put it behind HTTPS before using it on the internet.

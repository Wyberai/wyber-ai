# Drumpad Practice

Beats you can count. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3299 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Grooves on a sixteen-step grid.
- Tap tests scored against the beat.
- Clean tempo and streaks.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Recording or real drum samples; phone audio delay affects scores; no app store packages. Put it behind HTTPS before using it on the internet.

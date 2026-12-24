# Hosepipe Log

Garden jobs by season. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3280 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Jobs that come round each year.
- Which beds are thirsty; rain counts.
- A shared garden list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Weather feeds or plant identification; no app store packages. Put it behind HTTPS before using it on the internet.

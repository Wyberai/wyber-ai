# Skillswap Nights

Learn something after work from a neighbour. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3129 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Members propose evenings; staff approve them.
- Places with a waiting list that moves up.
- Teach to earn a credit, attend to spend one; no overspending.
- Attendance settles the credits, with a history.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Money of any kind, video calls. Put it behind HTTPS before using it on the internet.

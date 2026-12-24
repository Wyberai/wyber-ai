# Cinder Track Running Club

Nobody gets left behind: a running club website with pace groups, back runners and a register. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3378 and create the owner account. The website is at `/`; run leaders sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Pace groups for every run.
- Register needs a back runner.
- Runs and week streaks.
- Call a run off and tell people.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
GPS tracking, race timing or card payments. Put it behind HTTPS before using it on the internet.

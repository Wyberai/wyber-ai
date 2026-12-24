# Brightwater Cleaning

The flat you forgot you had: a cleaning company website with prices, rota and checklists. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3310 and create the owner account. The website is at `/`; the team signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Fixed price from the room count.
- One cleaner per home, sized to their day.
- Visits laid out ahead; skip with notice.
- Door checklist and unpaid visits.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or payroll. Put it behind HTTPS before using it on the internet.

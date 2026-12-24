# Vanta Strength Club

Coached lifting without the mirrors: a gym website with class booking. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3306 and create the owner account. The website is at `/`; coaches sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public timetable and free first session.
- Capped classes with waiting lists.
- Movement check before barbell work.
- Member page with lift estimates.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking membership payments or health screening. Put it behind HTTPS before using it on the internet.

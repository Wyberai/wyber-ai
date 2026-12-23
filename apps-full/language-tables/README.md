# Language Tables

Practise over coffee. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3188 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Weekly tables by language and level.
- Seat limits with a waiting list that moves up.
- Call a meeting off and tell everyone.
- Attendance, with repeat no-shows paused.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Payments, matching by skill, cafe bookings. Put it behind HTTPS before using it on the internet.

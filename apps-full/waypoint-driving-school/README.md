# Waypoint Driving School

Pass without dreading the next lesson: a driving school website with booking, lesson notes and a skills record. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3343 and create the owner account. The website is at `/`; instructors sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Hourly booking with your instructor.
- Ten lesson blocks and 48 hour cancellation.
- Written note of what to practise.
- Skills record before a test date is saved.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or booking the official test. Put it behind HTTPS before using it on the internet.

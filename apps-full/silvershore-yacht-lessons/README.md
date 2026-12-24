# Silvershore Yacht Lessons

Learn the ropes, then the tides: a sailing school website with courses, four berths a boat and a logbook. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3376 and create the owner account. The website is at `/`; instructors sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Four berths a boat.
- Weather moves the date.
- Signed logbook of miles.
- Logbook unlocks skipper courses.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
An accredited certification body, tide data or card payments. Put it behind HTTPS before using it on the internet.

# Orbit Planetarium Van

The night sky in your school hall: a mobile planetarium website with timetables, question cards and teacher packs. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3393 and create the owner account. The website is at `/`; the crew signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Classes into shows of thirty.
- Hall size check.
- Question cards answered.
- Teacher pack after the visit.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Route mapping or card payments. Put it behind HTTPS before using it on the internet.

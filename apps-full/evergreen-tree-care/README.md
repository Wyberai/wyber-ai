# Evergreen Tree Care

Climb, cut, clear: a tree surgeon's website with quotes, permits, nest checks and a climbing diary. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3341 and create the owner account. The website is at `/`; the yard signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Free survey requests, storm calls first.
- Written quotes that hold for 30 days.
- No booking for a protected tree without its permit.
- No job closed without a nest check.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or legal advice on tree protection. Put it behind HTTPS before using it on the internet.

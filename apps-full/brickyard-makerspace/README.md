# Brickyard Makerspace

Borrow a workshop: a makerspace website with inductions, machine hours and fault reports. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3375 and create the owner account. The website is at `/`; volunteers sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Induction unlocks each machine.
- Hours follow the membership.
- One person per machine per hour.
- Faults take a machine out.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Door access control, safety certification or card payments. Put it behind HTTPS before using it on the internet.

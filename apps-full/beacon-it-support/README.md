# Beacon IT Support

A human who fixes the printer: an IT support website with tickets, reply promises and plain words. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3348 and create the owner account. The website is at `/`; technicians sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Tickets with a reply deadline by plan.
- Remote fix tried before a visit.
- Time logged and priced.
- Passwords removed from anything typed.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Remote control software or card payments. Put it behind HTTPS before using it on the internet.

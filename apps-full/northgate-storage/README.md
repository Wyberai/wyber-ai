# Northgate Storage

Your things, dry and yours to visit: a self storage website with availability, agreements and gate codes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3351 and create the owner account. The website is at `/`; the office signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Live availability by unit size.
- Agreement signed online.
- Gate code after the first month is paid.
- Monthly bills; code stops when two weeks overdue.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or the gate hardware: it gives a keypad an endpoint to call. Put it behind HTTPS before using it on the internet.

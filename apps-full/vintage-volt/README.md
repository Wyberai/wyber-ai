# Vintage Volt

Old hi-fi, serviced and warranted. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3138 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- A service record with parts and time on every unit.
- Listed only after every test passes; later work voids it.
- One buyer per unit; holds lapse; warranty on sale.
- Fault reports judged against the warranty date.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments. Electrical safety testing is your responsibility. Put it behind HTTPS before using it on the internet.

# Highfield Equestrian

Calm horses, patient teaching: a riding yard website that matches riders to horses. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3363 and create the owner account. The website is at `/`; the yard signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Horses matched by weight and level.
- Four riders at most.
- Daily limits and resting horses.
- Guardian consent and hat check.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or livery billing. Put it behind HTTPS before using it on the internet.

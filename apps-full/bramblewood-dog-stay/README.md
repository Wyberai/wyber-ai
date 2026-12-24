# Bramblewood Dog Stay

No kennels, just a house with a big garden: a home boarding website with a four-dog limit. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3321 and create the owner account. The website is at `/`; the house signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Meet first, then ask for dates.
- Never more than four dogs.
- Vaccination dates checked against the stay.
- Daily notes and photos home.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or boarding licence records. Put it behind HTTPS before using it on the internet.

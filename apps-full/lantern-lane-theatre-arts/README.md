# Lantern Lane Theatre Arts

Every child gets a line: a Saturday theatre school website with places, register and cast list. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3344 and create the owner account. The website is at `/`; staff sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Free first class and waiting list.
- Register with named people who can collect.
- Allergies and photo consent on the register.
- Cast list that needs a line for every child.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or background checks on staff. Put it behind HTTPS before using it on the internet.

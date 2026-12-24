# Redwing Bicycles

Fixed by the person who answers the phone: a bike workshop website with day booking and approvals. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3327 and create the owner account. The website is at `/`; the workshop signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Books by the hours a day holds.
- Asks before any extra work.
- A page for each bike with the running total.
- Editable prices.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or parts stock. Put it behind HTTPS before using it on the internet.

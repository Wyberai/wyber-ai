# Silverbirch Care at Home

The same friendly face at the door: a home care website with small teams, rota and family updates. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3336 and create the owner account. The website is at `/`; the team signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- No more than three carers per person.
- Rota that never double books.
- Clock in, clock out and note.
- Family page and concern alerts.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A regulated care record or medication administration chart. Put it behind HTTPS before using it on the internet.

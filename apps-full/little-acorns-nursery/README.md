# Little Acorns Nursery

Muddy knees and calm afternoons: a nursery website with places and notes home. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3307 and create the owner account. The website is at `/`; staff sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public site showing space by room and day.
- Waiting list; offers only when every day fits.
- Monthly fee with sibling discount.
- Daily notes on a private family page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Safeguarding records, registers or payments; check data protection duties first. Put it behind HTTPS before using it on the internet.

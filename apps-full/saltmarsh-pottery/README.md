# Saltmarsh Pottery

Throw something lopsided and love it: a pottery studio website with courses and kiln tracking. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3309 and create the owner account. The website is at `/`; the studio signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public courses with wheels left.
- Booking with a mark for your pots.
- Each pot followed through the kiln.
- Glaze choice and ready notices.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments. Put it behind HTTPS before using it on the internet.

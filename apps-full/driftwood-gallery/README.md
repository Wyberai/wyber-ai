# Driftwood Gallery

Art made within sight of the sea: a gallery website with reservations, instalments and maker payments. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3357 and create the owner account. The website is at `/`; the gallery signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- One of one pieces held for three days.
- Interest free instalments on larger work.
- Openings with limited places.
- What each maker is owed.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, photo uploads (pieces are drawn) or consumer credit compliance. Put it behind HTTPS before using it on the internet.

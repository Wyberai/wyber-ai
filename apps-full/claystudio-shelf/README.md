# Claystudio Shelf

Studio pottery, one of each. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3187 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- One hold per piece, with a queue behind.
- Holds lapse and pass to the next.
- Maker shares and payouts.
- Commission requests.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, shipping. Put it behind HTTPS before using it on the internet.

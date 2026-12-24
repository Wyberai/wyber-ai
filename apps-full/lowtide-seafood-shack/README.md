# Lowtide Seafood Shack

Eat it on the wall: a seafood hatch website with a daily board, preorders and a hatch screen. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3385 and create the owner account. The website is at `/`; the hatch signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Board with portions that sell out.
- Pickup times with a limit.
- Ticket number and queue.
- Hatch screen and takings.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments (customers pay at the hatch) or food safety records. Put it behind HTTPS before using it on the internet.

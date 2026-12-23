# Gallerywall

Sell numbered prints for working artists. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3114 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Numbered editions that cannot be oversold.
- Reservations that lapse; sales issue a checkable certificate.
- Artist share on every sale, payments recorded, a page for each artist.
- A public wall of the works.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, image upload (works show as colour studies), shipping. Put it behind HTTPS before using it on the internet.

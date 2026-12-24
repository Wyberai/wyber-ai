# Loanshelf

A lending library for tools and equipment. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3069 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Items with several copies, reservations that never double book.
- Hand over, renew and return, with daily late fines.
- Damaged copies held back until repaired.
- Public list and a page where members reserve and renew.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Barcode scanning, card payments, sending email. Put it behind HTTPS before using it on the internet.

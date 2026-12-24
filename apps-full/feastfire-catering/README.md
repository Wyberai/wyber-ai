# Feastfire Catering

Feed a crowd without cooking. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3191 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Enquiry, quote, accept, deposit, confirm.
- Daily limits on events and guests.
- Dietary numbers and late changes.
- Shopping list from the guest count.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, food safety records, staff rotas. Put it behind HTTPS before using it on the internet.

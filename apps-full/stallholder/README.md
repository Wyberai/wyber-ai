# Stallholder

Pitch booking and layout for a regular market. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3034 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Traders apply online; only approved and insured ones get dates.
- A map of pitches per date, with power and category limits.
- Fees, attendance, and cancelling a date with refunds listed.
- Each trader has a page to ask for dates.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking card payments, sending email, street-trading licences. Put it behind HTTPS before using it on the internet.

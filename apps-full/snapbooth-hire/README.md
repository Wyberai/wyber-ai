# Snapbooth Hire

Booths that make the party. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3158 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Instant price with travel and extras.
- Deposit turns a held date into a booking.
- Travel days and attendant clashes blocked.
- Balances chased and recorded.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, contracts and e-signatures, photo galleries. Put it behind HTTPS before using it on the internet.

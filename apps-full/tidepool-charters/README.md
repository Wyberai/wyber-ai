# Tidepool Charters

Days on the water. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3171 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Seats or whole boat, never over licence.
- Named manifest with contacts and waivers.
- Deposits, balances and refunds tracked.
- Weather stand-downs tell everyone.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, tide or weather feeds, maritime compliance checks. Put it behind HTTPS before using it on the internet.

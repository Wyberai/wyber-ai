# Museum Hours

Timed entry and late nights. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3160 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Hourly entry slots that cannot oversell.
- Late-night, concession and member pricing.
- Live count of people in the building.
- Closing a day cancels and tells bookers.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, turnstiles, ticket barcodes. Put it behind HTTPS before using it on the internet.

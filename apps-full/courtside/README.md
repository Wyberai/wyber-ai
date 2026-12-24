# Courtside

Book the court, find a partner. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3116 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Court sheet by hour with peak and weekend prices.
- Limits on how much one player can hold.
- Open games others can join, with contacts shared only then.
- Weekly coaching blocks; fees received and use per court.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, floodlight or door control. Put it behind HTTPS before using it on the internet.

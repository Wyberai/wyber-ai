# Campfire Pitches

Quiet fields, proper fires. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3143 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Nights without overlap; two-night weekends.
- Unpaid holds lapse on their own.
- Firewood added on; dogs only where allowed.
- Fire bans tell affected guests and refund the wood.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, fire-risk data feeds, site licensing. Put it behind HTTPS before using it on the internet.

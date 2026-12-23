# Errand Stack

Group errands by street. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3258 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Today's round in your walking order.
- Claim, drop and sort as a household.
- Repeating errands come back.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Maps or route finding, location tracking, app store packages. Put it behind HTTPS before using it on the internet.

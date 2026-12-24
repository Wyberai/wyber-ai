# Housesit Circle

Your pets fed, your plants watered. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3189 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Vouched neighbours swap sits for points.
- Private care sheet for the sitter only.
- Keys tracked, visits logged day by day.
- Points follow the visits made.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Money, insurance, identity checks. Put it behind HTTPS before using it on the internet.

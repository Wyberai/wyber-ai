# Swaprack

Trade clothes, not money. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3123 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Member rails; offer one of yours for one of theirs.
- Contacts shared only on yes; done when both confirm.
- Each member's swap record.
- Reports, removal and pausing by moderators.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Photographs (items show as colour swatches), postage. Put it behind HTTPS before using it on the internet.

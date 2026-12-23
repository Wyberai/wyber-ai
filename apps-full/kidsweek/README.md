# Kidsweek

Holiday clubs with places left. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3137 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Places shown for every day; waiting list moves up.
- Family page with children, medical notes and collectors.
- Sibling discount and what is owing.
- Register: sign in, and out only to a named person.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, childcare vouchers. You remain responsible for safeguarding and registration rules. Put it behind HTTPS before using it on the internet.

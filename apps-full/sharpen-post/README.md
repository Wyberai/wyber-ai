# Sharpen Post

Mail your knives, get them back keen. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3142 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Priced by blade, with a weekly bench limit.
- Parcel checked in blade by blade.
- Extra work only after the customer says yes.
- Paid and counted before it is posted back.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, buying postage labels. Check your carrier's rules for posting blades. Put it behind HTTPS before using it on the internet.

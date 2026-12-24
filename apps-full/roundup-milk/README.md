# Roundup Milk

Doorstep round without the clipboard. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3229 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Standing orders by weekday, in walking order.
- Loading list, delivered or skipped with a reason.
- Month bill and holiday pause by customer link.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking payment, route maps, app store packages. Put it behind HTTPS before using it on the internet.

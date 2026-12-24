# Cuppa Stamps

Coffee cards that live on your phone. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3216 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Staff stamp by the customer's code.
- Full cards become single use free cup codes.
- Undo, hourly limit and per cafe report.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Till integration, QR scanning, app store packages. Put it behind HTTPS before using it on the internet.

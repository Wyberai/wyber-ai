# Prayer Times Circle

Gather when it is time. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3277 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Weekly times with one-off changes.
- Members say they are coming by link.
- Notices and expected numbers.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Calculated prayer times; no app store packages. Put it behind HTTPS before using it on the internet.

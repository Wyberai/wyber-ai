# Festival Plot

Your weekend line-up. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3291 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Set times with clashes and walking time.
- Each friend's plan by link.
- What the group most wants.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Official line-up feeds; no app store packages. Put it behind HTTPS before using it on the internet.

# Trailmark

Walks worth repeating. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3209 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Wishlist, planned and walked, with time estimates.
- Records a route from the phone while open.
- Share a walk; routes are never shared.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Maps or navigation, background tracking, app store packages. Put it behind HTTPS before using it on the internet.

# Climbtick

Routes sent and projected. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3243 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Fell or sent in one tap; flashes spotted.
- Grade pyramid per climber.
- Wall resets keep the history.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Route photos, outdoor topo data, app store packages. Put it behind HTTPS before using it on the internet.

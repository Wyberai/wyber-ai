# Quitline

Smoke-free days that add up. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3273 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Days, cigarettes not smoked and money saved.
- Three-minute craving wait and triggers.
- A supporter link that shows days only.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Medical care or nicotine advice; no app store packages. Put it behind HTTPS before using it on the internet.

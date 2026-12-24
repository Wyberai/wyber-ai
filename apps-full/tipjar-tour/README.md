# Tipjar Tour

Buskers' sets and takings. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3238 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Sets planned within each pitch's rules.
- Songs logged live; hat counted after.
- What pays per hour, and an audience page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking tips by card, pitch permits, app store packages. Put it behind HTTPS before using it on the internet.

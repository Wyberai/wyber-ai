# Signalboard

A public status page that tells it straight. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3090 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Incidents with a written update at every step and a cause to close.
- Ninety days of history and uptime worked out from real incidents.
- Email subscribers who confirm first and can leave.
- A warning when an open incident goes quiet.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Automatic monitoring or alerting, sending email or SMS. Put it behind HTTPS before using it on the internet.

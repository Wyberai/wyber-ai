# Petdiary

Walks, meals and vet notes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3288 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Ticks show who fed and walked.
- Treatments and jabs falling due.
- Weight history and a sitter page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Veterinary advice or push notifications; no app store packages. Put it behind HTTPS before using it on the internet.

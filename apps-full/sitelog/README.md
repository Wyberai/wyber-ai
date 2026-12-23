# Sitelog

Inspections, defects and the site diary for a building project. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3032 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Checklists walked on a phone, with photos of defects.
- Defects due by priority; fixed by the trade, closed by the manager.
- Sign-off only when every check is answered and nothing is open.
- A daily diary that cannot be rewritten.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Offline use, drawings and plan pins, statutory certificates. Put it behind HTTPS before using it on the internet.

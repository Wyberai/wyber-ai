# Chalkline

Coach marks attendance courtside. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3232 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- One tap register with medical notes in view.
- Families report absence from their link.
- Attendance rate and who has stopped coming.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Fees, fixtures and scores, app store packages. Put it behind HTTPS before using it on the internet.

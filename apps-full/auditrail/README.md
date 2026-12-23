# Auditrail

Audit findings and risk register. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3015 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Findings scored by likelihood and impact, due date set by severity, heat map.
- A fix needs a plan and evidence, and someone else must verify it.
- Accepted risks expire and come back.
- Full history on every finding, CSV export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
File uploads (evidence is a note and a link), control libraries, sending email. Put it behind HTTPS before using it on the internet.

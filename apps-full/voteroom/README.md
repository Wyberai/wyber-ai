# Voteroom

Decide as a group, quickly. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3246 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Own link per voter; no accounts needed.
- Suggest, shortlist, then rank.
- Instant run-off with each round shown.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Secret ballot audit, emailed invites, app store packages. Put it behind HTTPS before using it on the internet.

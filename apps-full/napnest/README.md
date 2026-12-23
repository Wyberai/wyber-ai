# Napnest

Baby sleep at a glance. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3210 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- One tap for settling, asleep and awake, shared by carers.
- Today's total, night wakes and usual time awake.
- Week chart and earlier sleeps added by hand.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sleep or health advice, breathing or safety monitoring, app store packages. Put it behind HTTPS before using it on the internet.

# Ringside

Score the fight round by round. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3274 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Ten-point scoring with knockdowns and fouls.
- Friends score by link without peeking.
- Room verdict against the official result.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Fight schedules or live results feeds; no app store packages. Put it behind HTTPS before using it on the internet.

# Medals Race

Training toward the start line. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3268 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- A week plan with easy weeks and a taper.
- Runs counted against each week.
- Finish estimate and medals.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
GPS tracking or coaching advice; no app store packages. Put it behind HTTPS before using it on the internet.

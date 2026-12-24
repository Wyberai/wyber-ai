# Chess Study

Openings until they stick. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3275 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Drill your side of each line.
- Spaced repetition by result.
- Progress, most missed and export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A chess engine or move legality checking; no app store packages. Put it behind HTTPS before using it on the internet.

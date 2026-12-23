# Readaloud Stars

Bedtime books tracked. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3285 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- A shelf with page bookmarks.
- A star for every night read.
- Monthly goal and a diary for school.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Book text or audiobooks; no app store packages. Put it behind HTTPS before using it on the internet.

# Tarot Notebook

Cards drawn and reflections. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3295 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- A 78-card deck in three spreads.
- Notes, then a look back later.
- Repeat cards and suits; export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Predictions or advice; card art is symbols; no app store packages. Put it behind HTTPS before using it on the internet.

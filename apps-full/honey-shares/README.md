# Honey Shares

Adopt a hive, get the harvest. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3197 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Shares per hive and season.
- Hive diary with private notes.
- Harvest split into jars after the keeper's part.
- Collection ticked off, spare jars counted.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, food labelling. Put it behind HTTPS before using it on the internet.

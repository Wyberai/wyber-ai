# Brewlog

Batches, tanks, ingredients and kegs for a small brewery. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3066 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Recipes that draw ingredients from stock when the mash starts.
- Tank map that will not double fill or overfill.
- Gravity log, ABV, and no conditioning until readings settle.
- Every keg tracked from filling to return.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Duty or excise returns, sensor hardware, food safety certification. Put it behind HTTPS before using it on the internet.

# Spendsnap

Money in the moment. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3205 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Note a purchase in seconds, even without a connection.
- Category budgets, monthly repeats, shop memory.
- Spreadsheet export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Bank feeds, receipt photos, financial advice, app store packages. Put it behind HTTPS before using it on the internet.

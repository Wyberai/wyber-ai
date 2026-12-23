# Sunday Market Online

Stalls you can order from midweek. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3176 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- One basket across stalls; weekly limits.
- Orders close before market day.
- Each stall packs its own part; shorts refunded off.
- Collection tent view and stall settlement.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, delivery, stallholder payouts by bank. Put it behind HTTPS before using it on the internet.

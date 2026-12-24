# Nestfund

Shared bills, fair splits and savings pots. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3073 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Bills that repeat, with due dates and queries.
- Weighted splits fixed on the day of payment, and the fewest payments to square up.
- Disputed bills move no money until resolved.
- Shared pots with goals and a record of who moved what.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Bank connection, moving money, tax or financial advice. Put it behind HTTPS before using it on the internet.

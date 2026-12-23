# Harvestpay

Piece-rate picking pay with a minimum-wage top-up. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3056 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Weigh trays against picker numbers at the rate on the day.
- Rejected trays with a reason; hours per day.
- Top-up to the hourly minimum, approval that locks the days, payslips.
- Each picker sees their own trays and payslips.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Scale hardware, tax or deductions, paying money, legal wage compliance. Put it behind HTTPS before using it on the internet.

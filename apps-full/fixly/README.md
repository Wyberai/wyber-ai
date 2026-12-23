# Fixly

A handyman firm's quotes, diary and invoices. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3112 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Requests online; written quotes the customer accepts or declines.
- Diary by half day that stops clashes and wrong-trade bookings.
- Hours and parts recorded; invoice from the agreed price.
- Win rate, money owed and earnings per hour.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, maps and routing, accounting links. Put it behind HTTPS before using it on the internet.

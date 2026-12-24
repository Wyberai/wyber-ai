# Momo Counter

Steamed to order, ready fast. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3147 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Order ahead with a pick-up number and a quoted wait.
- Kitchen queue from steamer to collected.
- Plates switched off or counted down as dough runs out.
- Paid before it leaves; takings and best sellers.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, delivery, a receipt printer. Put it behind HTTPS before using it on the internet.

# Plantparent

Houseplants with honest light advice. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3121 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Finder that rules plants out by light and pets, and says why.
- Reserve from stock that cannot be oversold.
- A watering diary and reminders for each plant taken home.
- Questions to the shop; which plants survive.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, delivery, scheduled reminder sending (press the button). Put it behind HTTPS before using it on the internet.

# Deskwise

Help desk. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3004 and create the owner account. The customer page is at `/?help`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Tickets with reply and solve targets by priority, private notes, saved replies.
- Customer help page with articles, and a private tracking link with rating.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Receiving or sending email, chat, attachments. Put it behind HTTPS before using it on the internet.
